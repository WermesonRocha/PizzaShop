import { beforeEach, describe, expect, it } from 'bun:test'
import { eq, sql } from 'drizzle-orm'
import { buildApp } from '@/http/app'
import { db } from '@/db/connection'
import { restaurants, users } from '@/db/schema'
import { resetDatabase } from './helpers/db'

const app = buildApp()

describe('register restaurant', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('cria manager e restaurante com sucesso', async () => {
    const response = await app.handle(
      new Request('http://localhost/restaurants', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          restaurantName: 'Pizza A',
          managerName: 'Gerente',
          phone: '11999999999',
          email: 'rest@example.com',
        }),
      }),
    )

    expect(response.status).toBe(204)

    const managers = await db
      .select()
      .from(users)
      .where(eq(users.email, 'rest@example.com'))
    expect(managers).toHaveLength(1)
    expect(managers[0].role).toBe('manager')

    const createdRestaurants = await db.select().from(restaurants)
    expect(createdRestaurants).toHaveLength(1)
    expect(createdRestaurants[0].managerId).toBe(managers[0].id)
  })

  it('retorna 409 para e-mail duplicado', async () => {
    await app.handle(
      new Request('http://localhost/restaurants', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          restaurantName: 'Pizza A',
          managerName: 'Gerente',
          phone: '11999999999',
          email: 'rest@example.com',
        }),
      }),
    )

    const response = await app.handle(
      new Request('http://localhost/restaurants', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          restaurantName: 'Pizza B',
          managerName: 'Outro',
          phone: '11888888888',
          email: 'rest@example.com',
        }),
      }),
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      code: 'EMAIL_ALREADY_EXISTS',
    })

    const allUsers = await db.select().from(users)
    const allRestaurants = await db.select().from(restaurants)
    expect(allUsers).toHaveLength(1)
    expect(allRestaurants).toHaveLength(1)
  })

  it('retorna 422 para e-mail inválido', async () => {
    const response = await app.handle(
      new Request('http://localhost/restaurants', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          restaurantName: 'Pizza A',
          managerName: 'Gerente',
          phone: '11999999999',
          email: 'invalido',
        }),
      }),
    )

    expect(response.status).toBe(422)

    const allUsers = await db.select().from(users)
    const allRestaurants = await db.select().from(restaurants)
    expect(allUsers).toHaveLength(0)
    expect(allRestaurants).toHaveLength(0)
  })

  it('faz rollback completo em falha no restaurante', async () => {
    await db.execute(
      sql.raw(
        "ALTER TABLE restaurants ADD CONSTRAINT test_force_rollback CHECK (name <> 'FORCE_ROLLBACK')",
      ),
    )

    try {
      const response = await app.handle(
        new Request('http://localhost/restaurants', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            restaurantName: 'FORCE_ROLLBACK',
            managerName: 'Gerente',
            phone: '11999999999',
            email: 'rollback@example.com',
          }),
        }),
      )

      expect(response.status).toBeGreaterThanOrEqual(500)

      const usersForEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, 'rollback@example.com'))
      expect(usersForEmail).toHaveLength(0)

      const orphanRestaurants = await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.name, 'FORCE_ROLLBACK'))
      expect(orphanRestaurants).toHaveLength(0)
    } finally {
      await db.execute(
        sql.raw(
          'ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS test_force_rollback',
        ),
      )
    }
  })
})
