import { beforeEach, describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'
import { db } from '@/db/connection'
import { evaluations } from '@/db/schema'
import { createUser, createRestaurant, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

beforeEach(async () => {
  await resetDatabase()
})

describe('evaluations', () => {
  it('GET returns only evaluations for managed restaurant', async () => {
    const managerA = await createUser({
      name: 'Manager A',
      email: 'managerA@example.com',
      role: 'manager',
    })
    const managerB = await createUser({
      name: 'Manager B',
      email: 'managerB@example.com',
      role: 'manager',
    })
    const customerA = await createUser({
      name: 'Customer A',
      email: 'customerA@example.com',
      role: 'customer',
    })
    const customerB = await createUser({
      name: 'Customer B',
      email: 'customerB@example.com',
      role: 'customer',
    })

    const restaurantA = await createRestaurant(managerA.id, 'Restaurant A')
    const restaurantB = await createRestaurant(managerB.id, 'Restaurant B')

    await db.insert(evaluations).values({
      customerId: customerA.id,
      restaurantId: restaurantA.id,
      rate: 5,
      comment: 'A',
    })
    await db.insert(evaluations).values({
      customerId: customerB.id,
      restaurantId: restaurantB.id,
      rate: 4,
      comment: 'B',
    })

    const cookieA = await loginAs(app, managerA.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations?pageIndex=0', {
        headers: { cookie: cookieA },
      }),
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as Array<{ restaurantId: string }>
    expect(body).toHaveLength(1)
    expect(body[0].restaurantId).toBe(restaurantA.id)
  })

  it('POST as customer creates evaluation', async () => {
    const managerA = await createUser({
      name: 'Manager A',
      email: 'managerA2@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer',
      email: 'customer2@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(managerA.id, 'Restaurant A')

    const cookie = await loginAs(app, customer.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          restaurantId: restaurant.id,
          rate: 5,
          comment: 'ok',
        }),
      }),
    )
    expect(res.status).toBe(201)

    const rows = await db.select().from(evaluations)
    expect(rows).toHaveLength(1)
    expect(rows[0].customerId).toBe(customer.id)
  })

  it('POST as manager returns 403', async () => {
    const manager = await createUser({
      name: 'Manager',
      email: 'manager3@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant')

    const cookie = await loginAs(app, manager.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          restaurantId: restaurant.id,
          rate: 5,
          comment: 'ok',
        }),
      }),
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
  })

  it('POST with nonexistent restaurant returns 404', async () => {
    const customer = await createUser({
      name: 'Customer',
      email: 'customer3@example.com',
      role: 'customer',
    })
    const cookie = await loginAs(app, customer.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          restaurantId: 'nao-existe',
          rate: 5,
          comment: 'ok',
        }),
      }),
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('GET as customer returns 401', async () => {
    const customer = await createUser({
      name: 'Customer',
      email: 'customer4@example.com',
      role: 'customer',
    })
    const cookie = await loginAs(app, customer.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations?pageIndex=0', {
        headers: { cookie },
      }),
    )
    expect(res.status).toBe(401)
  })
})
