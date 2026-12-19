import { beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@/db/connection'
import { orders } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

async function createOrdersSetup() {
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
  const restaurant = await createRestaurant(manager.id, 'Restaurant')
  const cookie = await loginAs(app, manager.id)

  return { manager, customer, restaurant, cookie }
}

async function insertOrder(input: {
  id: string
  restaurantId: string
  customerId: string
  status?: typeof orders.$inferInsert.status
  scheduledAt?: Date | null
  createdAt: Date
  totalInCents?: number
}) {
  await db.insert(orders).values({
    id: input.id,
    restaurantId: input.restaurantId,
    customerId: input.customerId,
    status: input.status ?? 'pending',
    scheduledAt: input.scheduledAt ?? null,
    createdAt: input.createdAt,
    totalInCents: input.totalInCents ?? 1000,
  })
}

async function getOrdersRequest(
  cookie: string,
  query: Record<string, string> = {},
) {
  const params = new URLSearchParams({ pageIndex: '0', ...query })
  return app.handle(
    new Request(`http://localhost/orders?${params.toString()}`, {
      headers: { cookie },
    }),
  )
}

describe('GET /orders', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('returns scheduledAt in contract for scheduled and immediate orders', async () => {
    const { customer, restaurant, cookie } = await createOrdersSetup()

    await insertOrder({
      id: 'scheduled-order',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T14:30:00Z'),
      createdAt: new Date('2026-12-19T13:00:00Z'),
    })
    await insertOrder({
      id: 'immediate-order',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: null,
      createdAt: new Date('2026-12-19T13:05:00Z'),
    })

    const res = await getOrdersRequest(cookie)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      orders: Array<{
        orderId: string
        createdAt: string
        scheduledAt: string | null
        status: string
        customerName: string
        total: number
      }>
      meta: { pageIndex: number; perPage: number; totalCount: number }
    }

    expect(body.meta).toEqual({ pageIndex: 0, perPage: 10, totalCount: 2 })

    const byId = new Map(body.orders.map((order) => [order.orderId, order]))
    expect(byId.get('immediate-order')).toMatchObject({
      orderId: 'immediate-order',
      status: 'pending',
      customerName: 'Customer',
      total: 1000,
      scheduledAt: null,
    })
    expect(byId.get('scheduled-order')).toMatchObject({
      orderId: 'scheduled-order',
      status: 'pending',
      customerName: 'Customer',
      total: 1000,
      scheduledAt: '2026-12-19T11:30:00-03:00',
    })
  })

  it('filters by scheduled, scheduledFrom and scheduledTo', async () => {
    const { customer, restaurant, cookie } = await createOrdersSetup()

    await insertOrder({
      id: 'immediate',
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: new Date('2026-12-19T10:00:00Z'),
    })
    await insertOrder({
      id: 'scheduled-early',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T14:00:00Z'),
      createdAt: new Date('2026-12-19T10:01:00Z'),
    })
    await insertOrder({
      id: 'scheduled-mid',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T14:30:00Z'),
      createdAt: new Date('2026-12-19T10:02:00Z'),
    })
    await insertOrder({
      id: 'scheduled-late',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T15:00:00Z'),
      createdAt: new Date('2026-12-19T10:03:00Z'),
    })

    const scheduledRes = await getOrdersRequest(cookie, {
      scheduled: 'scheduled',
    })
    expect(scheduledRes.status).toBe(200)
    const scheduledBody = (await scheduledRes.json()) as {
      orders: Array<{ orderId: string }>
      meta: { totalCount: number }
    }
    expect(scheduledBody.meta.totalCount).toBe(3)
    expect(scheduledBody.orders.map((order) => order.orderId)).toEqual([
      'scheduled-early',
      'scheduled-mid',
      'scheduled-late',
    ])

    const immediateRes = await getOrdersRequest(cookie, {
      scheduled: 'immediate',
    })
    expect(immediateRes.status).toBe(200)
    const immediateBody = (await immediateRes.json()) as {
      orders: Array<{ orderId: string }>
      meta: { totalCount: number }
    }
    expect(immediateBody.meta.totalCount).toBe(1)
    expect(immediateBody.orders.map((order) => order.orderId)).toEqual([
      'immediate',
    ])

    const rangeRes = await getOrdersRequest(cookie, {
      scheduledFrom: '2026-12-19T10:30:00-03:00',
      scheduledTo: '2026-12-19T15:30:00Z',
    })
    expect(rangeRes.status).toBe(200)
    const rangeBody = (await rangeRes.json()) as {
      orders: Array<{ orderId: string }>
      meta: { totalCount: number }
    }
    expect(rangeBody.meta.totalCount).toBe(3)
    expect(rangeBody.orders.map((order) => order.orderId)).toEqual([
      'scheduled-early',
      'scheduled-mid',
      'scheduled-late',
    ])

    const exactRes = await getOrdersRequest(cookie, {
      scheduledFrom: '2026-12-19T11:45:00-03:00',
      scheduledTo: '2026-12-19T12:00:00-03:00',
    })
    expect(exactRes.status).toBe(200)
    const exactBody = (await exactRes.json()) as {
      orders: Array<{ orderId: string }>
      meta: { totalCount: number }
    }
    expect(exactBody.meta.totalCount).toBe(1)
    expect(exactBody.orders.map((order) => order.orderId)).toEqual([
      'scheduled-late',
    ])
  })

  it('orders pending scheduled asc then immediate desc, and keeps existing status order for others', async () => {
    const { customer, restaurant, cookie } = await createOrdersSetup()

    // Pending scheduled orders: 11:30, 11:30 (tie broken by createdAt desc), 11:45
    await insertOrder({
      id: 'pending-scheduled-1145',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T14:45:00Z'),
      createdAt: new Date('2026-12-19T09:00:00Z'),
    })
    await insertOrder({
      id: 'pending-scheduled-1130-older',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T14:30:00Z'),
      createdAt: new Date('2026-12-19T09:01:00Z'),
    })
    await insertOrder({
      id: 'pending-scheduled-1130-newer',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T14:30:00Z'),
      createdAt: new Date('2026-12-19T09:05:00Z'),
    })
    // Pending immediate orders sorted by createdAt desc after scheduled ones
    await insertOrder({
      id: 'pending-immediate-older',
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: new Date('2026-12-19T09:02:00Z'),
    })
    await insertOrder({
      id: 'pending-immediate-newer',
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: new Date('2026-12-19T09:10:00Z'),
    })

    // Non-pending keep status rank, then createdAt desc; scheduledAt ignored
    await insertOrder({
      id: 'processing-older-scheduled-earlier',
      restaurantId: restaurant.id,
      customerId: customer.id,
      status: 'processing',
      scheduledAt: new Date('2026-12-19T14:30:00Z'),
      createdAt: new Date('2026-12-19T08:00:00Z'),
    })
    await insertOrder({
      id: 'processing-newer-scheduled-later',
      restaurantId: restaurant.id,
      customerId: customer.id,
      status: 'processing',
      scheduledAt: new Date('2026-12-19T14:45:00Z'),
      createdAt: new Date('2026-12-19T08:05:00Z'),
    })
    await insertOrder({
      id: 'delivering',
      restaurantId: restaurant.id,
      customerId: customer.id,
      status: 'delivering',
      createdAt: new Date('2026-12-19T08:10:00Z'),
    })
    await insertOrder({
      id: 'delivered',
      restaurantId: restaurant.id,
      customerId: customer.id,
      status: 'delivered',
      createdAt: new Date('2026-12-19T08:15:00Z'),
    })
    await insertOrder({
      id: 'canceled',
      restaurantId: restaurant.id,
      customerId: customer.id,
      status: 'canceled',
      createdAt: new Date('2026-12-19T08:20:00Z'),
    })

    const res = await getOrdersRequest(cookie, { perPage: '20' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      orders: Array<{ orderId: string }>
      meta: { totalCount: number }
    }

    expect(body.meta.totalCount).toBe(10)
    expect(body.orders.map((order) => order.orderId)).toEqual([
      'pending-scheduled-1130-newer',
      'pending-scheduled-1130-older',
      'pending-scheduled-1145',
      'pending-immediate-newer',
      'pending-immediate-older',
      'processing-newer-scheduled-later',
      'processing-older-scheduled-earlier',
      'delivering',
      'delivered',
      'canceled',
    ])
  })

  it('returns 422 VALIDATION for invalid query values', async () => {
    const { cookie } = await createOrdersSetup()

    const invalidScheduled = await getOrdersRequest(cookie, {
      scheduled: 'invalid',
    })
    expect(invalidScheduled.status).toBe(422)
    expect(await invalidScheduled.json()).toMatchObject({ code: 'VALIDATION' })

    const invalidFrom = await getOrdersRequest(cookie, {
      scheduledFrom: 'not-a-date',
    })
    expect(invalidFrom.status).toBe(422)
    expect(await invalidFrom.json()).toMatchObject({ code: 'VALIDATION' })
  })
})

describe('GET /orders/:id', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('includes scheduledAt formatted with offset and null for immediate orders', async () => {
    const { customer, restaurant, cookie } = await createOrdersSetup()

    await insertOrder({
      id: 'scheduled-order',
      restaurantId: restaurant.id,
      customerId: customer.id,
      scheduledAt: new Date('2026-12-19T14:30:00Z'),
      createdAt: new Date('2026-12-19T13:00:00Z'),
    })
    await insertOrder({
      id: 'immediate-order',
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: new Date('2026-12-19T13:00:00Z'),
    })

    const scheduledRes = await app.handle(
      new Request('http://localhost/orders/scheduled-order', {
        headers: { cookie },
      }),
    )
    expect(scheduledRes.status).toBe(200)
    const scheduledBody = (await scheduledRes.json()) as {
      id: string
      scheduledAt: string | null
    }
    expect(scheduledBody.id).toBe('scheduled-order')
    expect(scheduledBody.scheduledAt).toBe('2026-12-19T11:30:00-03:00')

    const immediateRes = await app.handle(
      new Request('http://localhost/orders/immediate-order', {
        headers: { cookie },
      }),
    )
    expect(immediateRes.status).toBe(200)
    const immediateBody = (await immediateRes.json()) as {
      id: string
      scheduledAt: string | null
    }
    expect(immediateBody.id).toBe('immediate-order')
    expect(immediateBody.scheduledAt).toBeNull()
  })
})
