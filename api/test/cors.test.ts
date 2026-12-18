import { beforeEach, describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'
import { createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()
let cookie = ''

beforeEach(async () => {
  await resetDatabase()
  const user = await createUser({
    name: 'Gerente',
    email: 'cors@example.com',
    role: 'manager',
  })
  cookie = await loginAs(app, user.id)
})

describe('CORS', () => {
  it('reflete origem permitida em resposta 200', async () => {
    const res = await app.handle(
      new Request('http://localhost/me', {
        headers: { origin: 'http://localhost:5173', cookie },
      }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'http://localhost:5173',
    )
  })
  it('não expõe origem não permitida', async () => {
    const res = await app.handle(
      new Request('http://localhost/me', {
        headers: { origin: 'https://evil.example', cookie },
      }),
    )
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
  it('não expõe quando não há Origin', async () => {
    const res = await app.handle(
      new Request('http://localhost/me', {
        headers: { cookie },
      }),
    )
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
  it('preflight respeita allowlist', async () => {
    const allowed = await app.handle(
      new Request('http://localhost/me', {
        method: 'OPTIONS',
        headers: {
          origin: 'http://localhost:5173',
          'access-control-request-method': 'GET',
        },
      }),
    )
    expect(allowed.headers.get('access-control-allow-origin')).toBe(
      'http://localhost:5173',
    )

    const denied = await app.handle(
      new Request('http://localhost/me', {
        method: 'OPTIONS',
        headers: {
          origin: 'https://evil.example',
          'access-control-request-method': 'GET',
        },
      }),
    )
    expect(denied.headers.get('access-control-allow-origin')).toBeNull()
  })
})
