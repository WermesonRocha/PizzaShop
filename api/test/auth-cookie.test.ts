import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test'
import { envSchema } from '@/env'
import { buildAuthCookieOptions } from '@/http/authentication'
import { buildApp } from '@/http/app'
import { createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()
const validEnv = {
  API_BASE_URL: 'http://localhost:3333',
  AUTH_REDIRECT_URL: 'http://localhost:5173',
  DB_URL: 'postgresql://docker:docker@localhost:5432/pizzashop',
  JWT_SECRET_KEY: 'a'.repeat(32),
  RESEND_API_KEY: 're_test',
  CORS_ORIGINS: 'http://localhost:5173',
}

afterEach(() => {
  setSystemTime()
})

describe('sessão', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('rejeita JWT_SECRET_KEY com menos de 32 caracteres', () => {
    expect(
      envSchema.safeParse({ ...validEnv, JWT_SECRET_KEY: 'curto' }).success,
    ).toBe(false)
    expect(envSchema.safeParse(validEnv).success).toBe(true)
  })

  it('configura cookie com sameSite lax e secure apenas em https', () => {
    expect(buildAuthCookieOptions('http://localhost:3333')).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: 604800,
      path: '/',
    })
    expect(buildAuthCookieOptions('https://api.example.com')).toMatchObject({
      secure: true,
    })
  })

  it('emite Set-Cookie endurecido e JWT com exp de 7 dias no login', async () => {
    const user = await createUser({
      name: 'Gerente',
      email: 'gerente@example.com',
      role: 'manager',
    })
    const cookie = await loginAs(app, user.id)
    const token = cookie.replace(/^auth=/, '')
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString(),
    )
    expect(payload.exp - payload.iat).toBe(7 * 86400)

    const { db } = await import('@/db/connection')
    const { authLinks } = await import('@/db/schema')
    const code = 'codigo-teste-cookie'
    await db.insert(authLinks).values({ userId: user.id, code })
    const loginResponse = await app.handle(
      new Request(
        `http://localhost/auth-links/authenticate?code=${code}&redirect=http://localhost:5173`,
      ),
    )
    const setCookie = loginResponse.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).toContain('Max-Age=604800')
    const loginCookie = setCookie.split(';')[0]
    const response = await app.handle(
      new Request('http://localhost/me', { headers: { cookie: loginCookie } }),
    )
    expect(response.status).toBe(200)
  })

  it('rejeita token expirado com 401', async () => {
    const user = await createUser({
      name: 'Expirado',
      email: 'expira@example.com',
      role: 'manager',
    })
    const cookie = await loginAs(app, user.id)
    setSystemTime(new Date(Date.now() + 8 * 86400 * 1000))
    const response = await app.handle(
      new Request('http://localhost/me', { headers: { cookie } }),
    )
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('signOut limpa o cookie auth com Path=/', async () => {
    const user = await createUser({
      name: 'Logout',
      email: 'logout@example.com',
      role: 'manager',
    })
    const cookie = await loginAs(app, user.id)
    const response = await app.handle(
      new Request('http://localhost/sign-out', {
        method: 'POST',
        headers: { cookie },
      }),
    )
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain('auth=;')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).toMatch(/Max-Age=0|Expires=/)
  })
})
