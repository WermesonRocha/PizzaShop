import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test'
import { eq } from 'drizzle-orm'
import { db } from '@/db/connection'
import { orders } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

// 10:00 em America/Sao_Paulo (-03:00)
const DEFAULT_NOW = new Date('2026-12-19T13:00:00Z')
const FUTURE = new Date('2026-12-19T11:30:00-03:00')
const PAST = new Date('2026-12-19T09:30:00-03:00')

async function createBaseSetup() {
  const manager = await createUser({
    name: 'Manager',
    email: 'manager@example.com',
    role: 'manager',
  })
  const restaurant = await createRestaurant(manager.id, 'Restaurant')
  const customer = await createUser({
    name: 'Customer',
    email: 'customer@example.com',
    role: 'customer',
  })

  return { manager, restaurant, customer }
}

async function createOrder(input: {
  customerId: string
  restaurantId: string
  status: 'processing' | 'delivering'
  scheduledAt: Date | null
}) {
  const [order] = await db
    .insert(orders)
    .values({
      customerId: input.customerId,
      restaurantId: input.restaurantId,
      totalInCents: 1000,
      status: input.status,
      scheduledAt: input.scheduledAt,
    })
    .returning()

  return order
}

async function requestTransition(
  orderId: string,
  action: 'dispatch' | 'deliver',
  cookie: string,
) {
  return app.handle(
    new Request(`http://localhost/orders/${orderId}/${action}`, {
      method: 'PATCH',
      headers: { cookie },
    }),
  )
}

beforeEach(async () => {
  setSystemTime(DEFAULT_NOW)
  await resetDatabase()
})

afterEach(() => {
  setSystemTime()
})

describe('scheduled order dispatch/deliver guards', () => {
  it('returns 400 SCHEDULED_NOT_DUE when dispatching before scheduledAt', async () => {
    const { manager, restaurant, customer } = await createBaseSetup()
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: 'processing',
      scheduledAt: FUTURE,
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestTransition(order.id, 'dispatch', cookie)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'SCHEDULED_NOT_DUE' })

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(orderRow.status).toBe('processing')
  })

  it('returns 400 SCHEDULED_NOT_DUE when delivering before scheduledAt', async () => {
    const { manager, restaurant, customer } = await createBaseSetup()
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: 'delivering',
      scheduledAt: FUTURE,
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestTransition(order.id, 'deliver', cookie)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'SCHEDULED_NOT_DUE' })

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(orderRow.status).toBe('delivering')
  })

  it('dispatches and delivers immediate or due scheduled orders', async () => {
    const { manager, restaurant, customer } = await createBaseSetup()
    const cookie = await loginAs(app, manager.id)

    for (const scheduledAt of [null, PAST]) {
      const dispatchOrder = await createOrder({
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: 'processing',
        scheduledAt,
      })
      const dispatchRes = await requestTransition(
        dispatchOrder.id,
        'dispatch',
        cookie,
      )
      expect(dispatchRes.status).toBe(204)

      const [dispatchedRow] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, dispatchOrder.id))
      expect(dispatchedRow.status).toBe('delivering')

      const deliverRes = await requestTransition(
        dispatchOrder.id,
        'deliver',
        cookie,
      )
      expect(deliverRes.status).toBe(204)

      const [deliveredRow] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, dispatchOrder.id))
      expect(deliveredRow.status).toBe('delivered')
    }
  })
})
