import { beforeEach, describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { buildApp } from '@/http/app'
import { db } from '@/db/connection'
import { users } from '@/db/schema'
import { resetDatabase } from './helpers/db'

const app = buildApp()

describe('register customer', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('cria cliente com sucesso', async () => {
    const response = await app.handle(
      new Request('http://localhost/customers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Ana',
          phone: '11999999999',
          email: 'ana@example.com',
        }),
      }),
    )

    expect(response.status).toBe(201)
    const body = await response.json()
    expect(body).toMatchObject({
      name: 'Ana',
      email: 'ana@example.com',
      role: 'customer',
    })

    const created = await db
      .select()
      .from(users)
      .where(eq(users.email, 'ana@example.com'))
    expect(created).toHaveLength(1)
    expect(created[0].role).toBe('customer')
  })

  it('retorna 409 para e-mail duplicado', async () => {
    await app.handle(
      new Request('http://localhost/customers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Ana',
          phone: '11999999999',
          email: 'ana@example.com',
        }),
      }),
    )

    const response = await app.handle(
      new Request('http://localhost/customers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Outra',
          phone: '11888888888',
          email: 'ana@example.com',
        }),
      }),
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      code: 'EMAIL_ALREADY_EXISTS',
    })

    const all = await db
      .select()
      .from(users)
      .where(eq(users.email, 'ana@example.com'))
    expect(all).toHaveLength(1)
  })

  it('retorna 400 VALIDATION_ERROR para dados inválidos', async () => {
    for (const body of [
      { name: 'Ana', phone: '11999999999', email: 'invalido' },
      { name: '', phone: '11999999999', email: 'ana@example.com' },
    ]) {
      const response = await app.handle(
        new Request('http://localhost/customers', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )
      expect(response.status).toBe(400)
      const json = (await response.json()) as {
        code: string
        issues?: unknown[]
      }
      expect(json).toMatchObject({ code: 'VALIDATION_ERROR' })
      expect(Array.isArray(json.issues)).toBe(true)
    }

    const all = await db.select().from(users)
    expect(all).toHaveLength(0)
  })
})
