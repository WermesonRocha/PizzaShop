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
import {
  orders,
  products,
  restaurantOpeningHours,
  restaurants,
} from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

const TODAY = '2026-12-19'
const SATURDAY = 6
// 10:00 em America/Sao_Paulo (-03:00)
const DEFAULT_NOW = new Date('2026-12-19T13:00:00Z')

async function loginAsAtCurrentSystemTime(userId: string) {
  const mockedNow = new Date()
  setSystemTime()
  try {
    return await loginAs(app, userId)
  } finally {
    setSystemTime(mockedNow)
  }
}

async function createBaseSetup(options?: {
  schedulingEnabled?: boolean
  capacity?: number
  withProduct?: boolean
}) {
  const manager = await createUser({
    name: 'Manager',
    email: 'manager@example.com',
    role: 'manager',
  })
  const restaurant = await createRestaurant(manager.id, 'Restaurant')

  await db
    .update(restaurants)
    .set({
      schedulingEnabled: options?.schedulingEnabled ?? true,
      schedulingCapacityPerWindow: options?.capacity ?? 5,
    })
    .where(eq(restaurants.id, restaurant.id))

  const customer = await createUser({
    name: 'Customer',
    email: 'customer@example.com',
    role: 'customer',
  })
  const otherCustomer = await createUser({
    name: 'Other Customer',
    email: 'other-customer@example.com',
    role: 'customer',
  })

  let product: typeof products.$inferSelect | null = null
  if (options?.withProduct) {
    const [createdProduct] = await db
      .insert(products)
      .values({
        name: 'Pizza',
        priceInCents: 1000,
        stock: 10,
        restaurantId: restaurant.id,
      })
      .returning()
    product = createdProduct

    await db.insert(restaurantOpeningHours).values({
      restaurantId: restaurant.id,
      dayOfWeek: SATURDAY,
      openTime: '11:00',
      closeTime: '13:00',
      closed: false,
    })
  }

  return { manager, restaurant, customer, otherCustomer, product }
}

async function createOrder(input: {
  customerId: string
  restaurantId: string
  status?: 'pending' | 'processing' | 'delivering' | 'delivered' | 'canceled'
  scheduledAt?: Date | null
}) {
  const [order] = await db
    .insert(orders)
    .values({
      customerId: input.customerId,
      restaurantId: input.restaurantId,
      totalInCents: 1000,
      status: input.status ?? 'pending',
      scheduledAt:
        input.scheduledAt === undefined
          ? new Date('2026-12-19T11:30:00-03:00')
          : input.scheduledAt,
    })
    .returning()

  return order
}

async function requestCancel(orderId: string, cookie?: string) {
  const headers: Record<string, string> = {}
  if (cookie) {
    headers.cookie = cookie
  }

  return app.handle(
    new Request(`http://localhost/orders/${orderId}/cancel`, {
      method: 'PATCH',
      headers,
    }),
  )
}

async function postOrder(
  restaurantId: string,
  body: unknown,
  cookie: string,
) {
  return app.handle(
    new Request(`http://localhost/restaurants/${restaurantId}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    }),
  )
}

async function requestAvailability(restaurantId: string, date: string) {
  return app.handle(
    new Request(
      `http://localhost/restaurants/${restaurantId}/scheduling-availability?date=${date}`,
    ),
  )
}

async function subscribeToEvents(managerId: string) {
  const managerCookie = await loginAsAtCurrentSystemTime(managerId)
  const controller = new AbortController()
  const res = await app.handle(
    new Request('http://localhost/events', {
      headers: { cookie: managerCookie },
      signal: controller.signal,
    }),
  )
  expect(res.status).toBe(200)

  if (!res.body) {
    throw new Error('SSE response has no body')
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  const connected = decoder.decode((await reader.read()).value)
  expect(connected).toContain(': connected')

  return {
    async nextMessage() {
      const timeout = new Promise<never>((_resolve, reject) => {
        setTimeout(
          () => reject(new Error('Timed out waiting for SSE event')),
          2000,
        )
      })
      const chunk = await Promise.race([reader.read(), timeout])
      if (chunk.done) {
        throw new Error('SSE stream ended before event')
      }
      return decoder.decode(chunk.value)
    },
    async close() {
      await reader.cancel()
      controller.abort()
    },
  }
}

beforeEach(async () => {
  await resetDatabase()
})

afterEach(() => {
  setSystemTime()
})

describe('PATCH /orders/:id/cancel', () => {
  it('returns 401 for unauthenticated requests', async () => {
    const { customer, restaurant } = await createBaseSetup()
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
    })

    const res = await requestCancel(order.id)
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('returns 403 for kitchen and delivery staff', async () => {
    const { restaurant, customer } = await createBaseSetup()
    const kitchen = await createUser({
      name: 'Kitchen',
      email: 'kitchen@example.com',
      role: 'kitchen',
      restaurantId: restaurant.id,
    })
    const delivery = await createUser({
      name: 'Delivery',
      email: 'delivery@example.com',
      role: 'delivery',
      restaurantId: restaurant.id,
    })
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
    })

    for (const user of [kitchen, delivery]) {
      const cookie = await loginAsAtCurrentSystemTime(user.id)
      const res = await requestCancel(order.id, cookie)
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
    }

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(orderRow.status).toBe('pending')
  })

  it('customer cancels own scheduled pending order and broadcasts', async () => {
    const { manager, restaurant, customer } = await createBaseSetup()
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
    })
    const customerCookie = await loginAsAtCurrentSystemTime(customer.id)
    const events = await subscribeToEvents(manager.id)

    try {
      const res = await requestCancel(order.id, customerCookie)
      expect(res.status).toBe(204)

      const [orderRow] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
      expect(orderRow.status).toBe('canceled')

      const message = await events.nextMessage()
      expect(message).toContain('event: order.updated')
      const dataLine = message
        .split('\n')
        .find((line) => line.startsWith('data: '))
      if (!dataLine) {
        throw new Error('SSE message has no data line')
      }
      expect(JSON.parse(dataLine.slice('data: '.length))).toMatchObject({
        orderId: order.id,
        status: 'canceled',
      })
    } finally {
      await events.close()
    }
  })

  it('customer can cancel own scheduled pending order even after scheduled time passed', async () => {
    const { restaurant, customer } = await createBaseSetup()
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      scheduledAt: new Date('2020-01-01T11:30:00-03:00'),
    })
    const customerCookie = await loginAsAtCurrentSystemTime(customer.id)

    const res = await requestCancel(order.id, customerCookie)
    expect(res.status).toBe(204)

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(orderRow.status).toBe('canceled')
  })

  it('customer cannot cancel own immediate pending order', async () => {
    const { restaurant, customer } = await createBaseSetup()
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      scheduledAt: null,
    })
    const customerCookie = await loginAsAtCurrentSystemTime(customer.id)

    const res = await requestCancel(order.id, customerCookie)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'STATUS_NOT_VALID' })

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(orderRow.status).toBe('pending')
  })

  it('customer cannot cancel own scheduled order that is not pending', async () => {
    const { restaurant, customer } = await createBaseSetup()
    const customerCookie = await loginAsAtCurrentSystemTime(customer.id)

    for (const status of [
      'processing',
      'delivering',
      'delivered',
      'canceled',
    ] as const) {
      const order = await createOrder({
        customerId: customer.id,
        restaurantId: restaurant.id,
        status,
      })

      const res = await requestCancel(order.id, customerCookie)
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'STATUS_NOT_VALID' })

      const [orderRow] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
      expect(orderRow.status).toBe(status)
    }
  })

  it('returns 404 for another customer order without leaking existence', async () => {
    const { restaurant, otherCustomer } = await createBaseSetup()
    const manager2 = await createUser({
      name: 'Manager2',
      email: 'manager2@example.com',
      role: 'manager',
    })
    const restaurant2 = await createRestaurant(manager2.id, 'Restaurant 2')
    const customer = await createUser({
      name: 'Customer2',
      email: 'customer2@example.com',
      role: 'customer',
    })
    const cookie = await loginAsAtCurrentSystemTime(customer.id)

    const sameRestaurantOrder = await createOrder({
      customerId: otherCustomer.id,
      restaurantId: restaurant.id,
    })
    const otherRestaurantOrder = await createOrder({
      customerId: otherCustomer.id,
      restaurantId: restaurant2.id,
    })

    for (const order of [sameRestaurantOrder, otherRestaurantOrder]) {
      const res = await requestCancel(order.id, cookie)
      expect(res.status).toBe(404)
      expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
    }

    for (const order of [sameRestaurantOrder, otherRestaurantOrder]) {
      const [orderRow] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
      expect(orderRow.status).toBe('pending')
    }
  })

  it('returns 404 for nonexistent order for customers and staff', async () => {
    const { manager, restaurant, customer } = await createBaseSetup()
    const customerCookie = await loginAsAtCurrentSystemTime(customer.id)
    const managerCookie = await loginAsAtCurrentSystemTime(manager.id)

    const otherManager = await createUser({
      name: 'Manager2',
      email: 'manager2@example.com',
      role: 'manager',
    })
    const otherRestaurant = await createRestaurant(otherManager.id, 'Other')
    const otherOrder = await createOrder({
      customerId: customer.id,
      restaurantId: otherRestaurant.id,
    })

    for (const cookie of [customerCookie, managerCookie]) {
      const res = await requestCancel('nao-existe', cookie)
      expect(res.status).toBe(404)
      expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
    }

    const foreignRes = await requestCancel(otherOrder.id, managerCookie)
    expect(foreignRes.status).toBe(404)
    expect(await foreignRes.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('manager and admin can cancel pending and processing orders', async () => {
    const { manager, restaurant, customer } = await createBaseSetup()
    const admin = await createUser({
      name: 'Admin',
      email: 'admin@example.com',
      role: 'admin',
      restaurantId: restaurant.id,
    })
    const managerCookie = await loginAsAtCurrentSystemTime(manager.id)
    const adminCookie = await loginAsAtCurrentSystemTime(admin.id)

    const pendingOrder = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: 'pending',
      scheduledAt: new Date('2026-12-19T11:30:00-03:00'),
    })
    const processingOrder = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: 'processing',
      scheduledAt: new Date('2026-12-19T11:30:00-03:00'),
    })
    const adminOrder = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: 'pending',
    })

    const pendingRes = await requestCancel(pendingOrder.id, managerCookie)
    expect(pendingRes.status).toBe(204)

    const processingRes = await requestCancel(
      processingOrder.id,
      managerCookie,
    )
    expect(processingRes.status).toBe(204)

    const adminRes = await requestCancel(adminOrder.id, adminCookie)
    expect(adminRes.status).toBe(204)

    for (const order of [pendingOrder, processingOrder, adminOrder]) {
      const [orderRow] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, order.id))
      expect(orderRow.status).toBe('canceled')
    }
  })

  it('manager cannot cancel delivering, delivered or canceled orders', async () => {
    const { manager, restaurant, customer } = await createBaseSetup()
    const managerCookie = await loginAsAtCurrentSystemTime(manager.id)

    for (const status of ['delivering', 'delivered', 'canceled'] as const) {
      const order = await createOrder({
        customerId: customer.id,
        restaurantId: restaurant.id,
        status,
      })

      const res = await requestCancel(order.id, managerCookie)
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'STATUS_NOT_VALID' })
    }
  })

  it('applies error precedence: auth 401 before role 403 before existence 404', async () => {
    const { restaurant, customer } = await createBaseSetup()
    const kitchen = await createUser({
      name: 'Kitchen',
      email: 'kitchen@example.com',
      role: 'kitchen',
      restaurantId: restaurant.id,
    })
    const kitchenCookie = await loginAsAtCurrentSystemTime(kitchen.id)
    const customerCookie = await loginAsAtCurrentSystemTime(customer.id)

    // Unauthenticated always 401, even for nonexistent order.
    const unauthRes = await requestCancel('nao-existe')
    expect(unauthRes.status).toBe(401)
    expect(await unauthRes.json()).toMatchObject({ code: 'UNAUTHORIZED' })

    // Unauthorized role always 403, even for nonexistent order.
    const kitchenRes = await requestCancel('nao-existe', kitchenCookie)
    expect(kitchenRes.status).toBe(403)
    expect(await kitchenRes.json()).toMatchObject({ code: 'FORBIDDEN' })

    // Customer nonexistent order is 404 (not 400).
    const customerRes = await requestCancel('nao-existe', customerCookie)
    expect(customerRes.status).toBe(404)
    expect(await customerRes.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('releases window capacity on cancel without restoring stock', async () => {
    setSystemTime(DEFAULT_NOW)
    const { restaurant, customer, product } = await createBaseSetup({
      capacity: 1,
      withProduct: true,
    })
    const customerCookie = await loginAsAtCurrentSystemTime(customer.id)

    const firstRes = await postOrder(
      restaurant.id,
      {
        items: [{ productId: product!.id, quantity: 2 }],
        scheduledAt: '2026-12-19T11:30:00-03:00',
      },
      customerCookie,
    )
    expect(firstRes.status).toBe(201)
    const { orderId } = (await firstRes.json()) as { orderId: string }

    const availabilityBefore = await requestAvailability(restaurant.id, TODAY)
    expect(availabilityBefore.status).toBe(200)
    expect(await availabilityBefore.json()).toMatchObject({
      enabled: true,
      windows: [
        {
          start: '2026-12-19T11:00:00-03:00',
          end: '2026-12-19T11:30:00-03:00',
          booked: 0,
          available: 1,
        },
        {
          start: '2026-12-19T11:30:00-03:00',
          end: '2026-12-19T12:00:00-03:00',
          booked: 1,
          available: 0,
        },
        {
          start: '2026-12-19T12:00:00-03:00',
          end: '2026-12-19T12:30:00-03:00',
          booked: 0,
          available: 1,
        },
        {
          start: '2026-12-19T12:30:00-03:00',
          end: '2026-12-19T13:00:00-03:00',
          booked: 0,
          available: 1,
        },
      ],
    })

    const cancelRes = await requestCancel(orderId, customerCookie)
    expect(cancelRes.status).toBe(204)

    const availabilityAfter = await requestAvailability(restaurant.id, TODAY)
    expect(availabilityAfter.status).toBe(200)
    expect(await availabilityAfter.json()).toMatchObject({
      enabled: true,
      windows: [
        {
          start: '2026-12-19T11:00:00-03:00',
          end: '2026-12-19T11:30:00-03:00',
          booked: 0,
          available: 1,
        },
        {
          start: '2026-12-19T11:30:00-03:00',
          end: '2026-12-19T12:00:00-03:00',
          booked: 0,
          available: 1,
        },
        {
          start: '2026-12-19T12:00:00-03:00',
          end: '2026-12-19T12:30:00-03:00',
          booked: 0,
          available: 1,
        },
        {
          start: '2026-12-19T12:30:00-03:00',
          end: '2026-12-19T13:00:00-03:00',
          booked: 0,
          available: 1,
        },
      ],
    })

    const [productAfterCancel] = await db
      .select()
      .from(products)
      .where(eq(products.id, product!.id))
    expect(productAfterCancel.stock).toBe(8)

    const secondRes = await postOrder(
      restaurant.id,
      {
        items: [{ productId: product!.id, quantity: 1 }],
        scheduledAt: '2026-12-19T11:30:00-03:00',
      },
      customerCookie,
    )
    expect(secondRes.status).toBe(201)

    const [productAfterSecond] = await db
      .select()
      .from(products)
      .where(eq(products.id, product!.id))
    expect(productAfterSecond.stock).toBe(7)
  })
})
