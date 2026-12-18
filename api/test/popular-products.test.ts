import { beforeEach, describe, expect, it } from 'bun:test'
import { sql } from 'drizzle-orm'
import { db } from '@/db/connection'
import { products, orders, orderItems } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

describe('popular products', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('returns top 5 ordered by amount desc', async () => {
    const manager = await createUser({
      name: 'Gerente',
      email: 'g@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)
    const customer = await createUser({
      name: 'Cliente',
      email: 'c@example.com',
      role: 'customer',
    })

    const productDefs = [
      { name: 'P1', count: 3 },
      { name: 'P2', count: 2 },
      { name: 'P3', count: 1 },
      { name: 'P4', count: 4 },
      { name: 'P5', count: 2 },
      { name: 'P6', count: 1 },
    ]

    const createdProducts: { id: string; name: string }[] = []
    for (const def of productDefs) {
      const [p] = await db
        .insert(products)
        .values({
          name: def.name,
          priceInCents: 1000,
          restaurantId: restaurant.id,
        })
        .returning()
      createdProducts.push(p as { id: string; name: string })
    }

    for (let i = 0; i < productDefs.length; i++) {
      const def = productDefs[i]
      const product = createdProducts[i]
      const [order] = await db
        .insert(orders)
        .values({
          customerId: customer.id,
          restaurantId: restaurant.id,
          totalInCents: 1000,
        })
        .returning()
      for (let j = 0; j < def.count; j++) {
        await db.insert(orderItems).values({
          orderId: order.id,
          productId: product.id,
          quantity: 1,
          priceInCents: 1000,
        })
      }
    }

    const cookie = await loginAs(app, manager.id)
    const res = await app.handle(
      new Request('http://localhost/metrics/popular-products', {
        headers: { cookie },
      }),
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as Array<{
      product: string
      amount: number
    }>
    expect(Array.isArray(body)).toBe(true)
    expect(body.length).toBeLessThanOrEqual(5)
    expect(body[0].amount).toBe(4)
    for (let i = 1; i < body.length; i++) {
      expect(body[i - 1].amount).toBeGreaterThanOrEqual(body[i].amount)
    }
  })

  it('propagates db error as 500', async () => {
    const manager = await createUser({
      name: 'Gerente2',
      email: 'g2@example.com',
      role: 'manager',
    })
    await createRestaurant(manager.id)
    const cookie = await loginAs(app, manager.id)

    await db.execute(
      sql.raw('ALTER TABLE "order_items" RENAME TO "order_items_tmp"'),
    )
    try {
      const res = await app.handle(
        new Request('http://localhost/metrics/popular-products', {
          headers: { cookie },
        }),
      )
      expect(res.status).toBe(500)
    } finally {
      await db.execute(
        sql.raw('ALTER TABLE "order_items_tmp" RENAME TO "order_items"'),
      )
    }
  })
})
