import { beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@/db/connection'
import { orders, orderItems, products } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createUser, createRestaurant, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

beforeEach(async () => {
  await resetDatabase()
})

describe('create order', () => {
  it('customer creates order with valid items', async () => {
    const manager = await createUser({
      name: 'Manager',
      email: 'manager@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer',
      email: 'customer@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant A')

    const [product] = await db
      .insert(products)
      .values({
        name: 'Pizza',
        priceInCents: 1000,
        stock: 10,
        restaurantId: restaurant.id,
      })
      .returning()

    const cookie = await loginAs(app, customer.id)

    const res = await app.handle(
      new Request(`http://localhost/restaurants/${restaurant.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: 2 }],
        }),
      }),
    )
    expect(res.status).toBe(201)

    const orderRows = await db.select().from(orders)
    expect(orderRows).toHaveLength(1)
    expect(orderRows[0].totalInCents).toBe(2000)

    const itemRows = await db.select().from(orderItems)
    expect(itemRows).toHaveLength(1)
    expect(itemRows[0].quantity).toBe(2)
    expect(itemRows[0].priceInCents).toBe(1000)
  })

  it('quantity 0 returns 422', async () => {
    const manager = await createUser({
      name: 'Manager2',
      email: 'manager2@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer2',
      email: 'customer2@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant B')
    const [product] = await db
      .insert(products)
      .values({
        name: 'Pizza',
        priceInCents: 1000,
        stock: 10,
        restaurantId: restaurant.id,
      })
      .returning()
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(
      new Request(`http://localhost/restaurants/${restaurant.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: 0 }],
        }),
      }),
    )
    expect(res.status).toBe(422)
  })

  it('quantity -1 returns 422', async () => {
    const manager = await createUser({
      name: 'Manager3',
      email: 'manager3@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer3',
      email: 'customer3@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant C')
    const [product] = await db
      .insert(products)
      .values({
        name: 'Pizza',
        priceInCents: 1000,
        stock: 10,
        restaurantId: restaurant.id,
      })
      .returning()
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(
      new Request(`http://localhost/restaurants/${restaurant.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: -1 }],
        }),
      }),
    )
    expect(res.status).toBe(422)
  })

  it('quantity 100 returns 422', async () => {
    const manager = await createUser({
      name: 'Manager4',
      email: 'manager4@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer4',
      email: 'customer4@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant D')
    const [product] = await db
      .insert(products)
      .values({
        name: 'Pizza',
        priceInCents: 1000,
        stock: 10,
        restaurantId: restaurant.id,
      })
      .returning()
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(
      new Request(`http://localhost/restaurants/${restaurant.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          items: [{ productId: product.id, quantity: 100 }],
        }),
      }),
    )
    expect(res.status).toBe(422)
  })

  it('empty items returns 422', async () => {
    const manager = await createUser({
      name: 'Manager5',
      email: 'manager5@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer5',
      email: 'customer5@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant E')
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(
      new Request(`http://localhost/restaurants/${restaurant.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ items: [] }),
      }),
    )
    expect(res.status).toBe(422)
  })

  it('51 items returns 422', async () => {
    const manager = await createUser({
      name: 'Manager6',
      email: 'manager6@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer6',
      email: 'customer6@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant F')
    const [product] = await db
      .insert(products)
      .values({
        name: 'Pizza',
        priceInCents: 1000,
        stock: 10,
        restaurantId: restaurant.id,
      })
      .returning()
    const cookie = await loginAs(app, customer.id)
    const items = Array.from({ length: 51 }, () => ({
      productId: product.id,
      quantity: 1,
    }))
    const res = await app.handle(
      new Request(`http://localhost/restaurants/${restaurant.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ items }),
      }),
    )
    expect(res.status).toBe(422)
  })

  it('nonexistent restaurant returns 404', async () => {
    const customer = await createUser({
      name: 'Customer7',
      email: 'customer7@example.com',
      role: 'customer',
    })
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(
      new Request('http://localhost/restaurants/nao-existe/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ items: [{ productId: 'prod', quantity: 1 }] }),
      }),
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('manager creating order returns 403', async () => {
    const manager = await createUser({
      name: 'Manager8',
      email: 'manager8@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant G')
    const cookie = await loginAs(app, manager.id)
    const res = await app.handle(
      new Request(`http://localhost/restaurants/${restaurant.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ items: [{ productId: 'prod', quantity: 1 }] }),
      }),
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
  })

  it('product from another restaurant or nonexistent returns 400 and no order', async () => {
    const managerA = await createUser({
      name: 'ManagerA',
      email: 'managerA@example.com',
      role: 'manager',
    })
    const managerB = await createUser({
      name: 'ManagerB',
      email: 'managerB@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer9',
      email: 'customer9@example.com',
      role: 'customer',
    })
    const restaurantA = await createRestaurant(managerA.id, 'Restaurant A2')
    const restaurantB = await createRestaurant(managerB.id, 'Restaurant B2')
    const [productB] = await db
      .insert(products)
      .values({
        name: 'Pizza B',
        priceInCents: 1000,
        stock: 10,
        restaurantId: restaurantB.id,
      })
      .returning()
    const cookie = await loginAs(app, customer.id)

    // product from another restaurant
    const res1 = await app.handle(
      new Request(`http://localhost/restaurants/${restaurantA.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          items: [{ productId: productB.id, quantity: 1 }],
        }),
      }),
    )
    expect(res1.status).toBe(400)
    expect(await res1.json()).toMatchObject({ code: 'PRODUCT_NOT_AVAILABLE' })

    // nonexistent product
    const res2 = await app.handle(
      new Request(`http://localhost/restaurants/${restaurantA.id}/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          items: [{ productId: 'nao-existe', quantity: 1 }],
        }),
      }),
    )
    expect(res2.status).toBe(400)
    expect(await res2.json()).toMatchObject({ code: 'PRODUCT_NOT_AVAILABLE' })

    const orderRows = await db.select().from(orders)
    expect(orderRows).toHaveLength(0)
  })
})
