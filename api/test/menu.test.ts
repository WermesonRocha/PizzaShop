import { beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@/db/connection'
import { products } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

describe('menu (GET /menu)', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('returns products ordered by name for the managed restaurant', async () => {
    const manager = await createUser({
      name: 'Gerente',
      email: 'g@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)
    await db.insert(products).values([
      { name: 'Zebra', priceInCents: 1000, restaurantId: restaurant.id },
      { name: 'Alpha', priceInCents: 2000, restaurantId: restaurant.id },
    ])

    const cookie = await loginAs(app, manager.id)
    const res = await app.handle(
      new Request('http://localhost/menu', { headers: { cookie } }),
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as { products: { name: string }[] }
    expect(body.products.map((p) => p.name)).toEqual(['Alpha', 'Zebra'])
  })

  it('returns 401 without cookie', async () => {
    const res = await app.handle(new Request('http://localhost/menu'))
    expect(res.status).toBe(401)
  })

  it('returns 401 for customer (not a manager)', async () => {
    const customer = await createUser({
      name: 'Cliente',
      email: 'c@example.com',
      role: 'customer',
    })
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(
      new Request('http://localhost/menu', { headers: { cookie } }),
    )
    expect(res.status).toBe(401)
  })
})