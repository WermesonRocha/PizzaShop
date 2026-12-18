import {
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from 'bun:test'
import path from 'path'

const sent: Array<{ to: string; authLink: string }> = []
let failNext = false

const mailPath = path.resolve(
  import.meta.dir,
  '../src/mail/send-authentication-link.ts',
)
mock.module(mailPath, () => ({
  sendAuthenticationEmail: async (input: { to: string; authLink: string }) => {
    if (failNext) {
      failNext = false
      throw new Error('mail provider down')
    }
    sent.push(input)
  },
}))

const { buildApp } = await import('@/http/app')
const { db } = await import('@/db/connection')
const { authLinks } = await import('@/db/schema')
const { eq } = await import('drizzle-orm')
const { resetDatabase, createUser } = await import('./helpers/db')

const app = buildApp()
const postAuthenticate = (email: string) =>
  app.handle(
    new Request('http://localhost/authenticate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    }),
  )

beforeEach(async () => {
  await resetDatabase()
  sent.length = 0
  failNext = false
})
afterAll(() => {
  mock.restore()
})

describe('magic link', () => {
  it('responde 200 para e-mail inexistente sem criar link nem enviar', async () => {
    const res = await postAuthenticate('nao@example.com')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(sent).toHaveLength(0)
    const links = await db.select().from(authLinks)
    expect(links).toHaveLength(0)
  })

  it('envia para e-mail existente, invalida anterior e não expõe código em resposta/log', async () => {
    const user = await createUser({
      name: 'Ana',
      email: 'ana@example.com',
      role: 'customer',
    })
    const logSpy = spyOn(console, 'log')
    const errorSpy = spyOn(console, 'error')
    try {
      const first = await postAuthenticate('ana@example.com')
      const second = await postAuthenticate('ana@example.com')
      expect(first.status).toBe(200)
      expect(second.status).toBe(200)
      const secondBody = await second.text()
      expect(secondBody).not.toContain('code=')
      expect(secondBody).not.toContain('/auth-links/authenticate')
      expect(sent).toHaveLength(2)
      expect(sent[0].authLink).toContain('/auth-links/authenticate?')
      expect(sent[0].authLink).toContain('code=')
      const userLinks = await db
        .select()
        .from(authLinks)
        .where(eq(authLinks.userId, user.id))
      expect(userLinks).toHaveLength(1)
      const sentCode = new URL(sent[1].authLink).searchParams.get('code') ?? ''
      expect(userLinks[0].code).toBe(sentCode)
      const logged = [...logSpy.mock.calls, ...errorSpy.mock.calls]
        .flat()
        .join(' ')
      expect(logged).not.toContain('/auth-links/authenticate')
      expect(logged).not.toContain(sentCode ?? '')
    } finally {
      logSpy.mockRestore()
      errorSpy.mockRestore()
    }
  })

  it('falha no envio retorna 200, remove o link criado e não loga código/link', async () => {
    const user = await createUser({
      name: 'Bia',
      email: 'bia@example.com',
      role: 'customer',
    })
    failNext = true
    const errorSpy = spyOn(console, 'error')
    try {
      const res = await postAuthenticate('bia@example.com')
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true })
      const links = await db
        .select()
        .from(authLinks)
        .where(eq(authLinks.userId, user.id))
      expect(links).toHaveLength(0)
      const logged = errorSpy.mock.calls.flat().join(' ')
      expect(logged).not.toContain('/auth-links/authenticate')
      expect(logged).not.toContain('code=')
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('aplica limite de 5 requisições por e-mail existente e inexistente', async () => {
    await createUser({
      name: 'Limitado',
      email: 'rate-existing@example.com',
      role: 'customer',
    })
    for (let i = 0; i < 5; i++) {
      expect((await postAuthenticate('rate-existing@example.com')).status).toBe(
        200,
      )
    }
    const blockedExisting = await postAuthenticate('rate-existing@example.com')
    expect(blockedExisting.status).toBe(429)
    expect(await blockedExisting.json()).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    })

    for (let i = 0; i < 5; i++) {
      expect((await postAuthenticate('rate-unknown@example.com')).status).toBe(
        200,
      )
    }
    const blockedUnknown = await postAuthenticate('rate-unknown@example.com')
    expect(blockedUnknown.status).toBe(429)
    expect(await blockedUnknown.json()).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    })
  })

  it('rejeita código expirado/reutilizado e ignora redirect arbitrário', async () => {
    const user = await createUser({
      name: 'Link',
      email: 'link@example.com',
      role: 'customer',
    })
    await db.insert(authLinks).values({
      userId: user.id,
      code: 'codigo-expirado',
      createdAt: new Date(Date.now() - 16 * 60 * 1000),
    })
    const expired = await app.handle(
      new Request(
        'http://localhost/auth-links/authenticate?code=codigo-expirado&redirect=http://localhost:5173',
      ),
    )
    expect(expired.status).toBe(401)

    const code = 'codigo-valido'
    await db.insert(authLinks).values({ userId: user.id, code })
    const evil = await app.handle(
      new Request(
        `http://localhost/auth-links/authenticate?code=${code}&redirect=https://evil.example`,
      ),
    )
    expect(evil.headers.get('location')).toBe('http://localhost:5173')
    const reused = await app.handle(
      new Request(
        `http://localhost/auth-links/authenticate?code=${code}&redirect=http://localhost:5173`,
      ),
    )
    expect(reused.status).toBe(401)
  })
})
