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
  orderItems,
  products,
  restaurantOpeningHours,
  restaurants,
} from '@/db/schema'
import { buildApp } from '@/http/app'
import { clearGeocodingCache } from '@/http/routes/get-order-tracking'
import { createUser, createRestaurant, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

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

async function createSchedulingSetup(options?: {
  enabled?: boolean
  capacity?: number
  openTime?: string
  closeTime?: string
  closed?: boolean
  manuallyClosed?: boolean
  withHours?: boolean
  dayOfWeek?: number
  stock?: number
}) {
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

  await db
    .update(restaurants)
    .set({
      schedulingEnabled: options?.enabled ?? true,
      schedulingCapacityPerWindow: options?.capacity ?? 5,
      isManuallyClosed: options?.manuallyClosed ?? false,
    })
    .where(eq(restaurants.id, restaurant.id))

  if (options?.withHours !== false) {
    await db.insert(restaurantOpeningHours).values({
      restaurantId: restaurant.id,
      dayOfWeek: options?.dayOfWeek ?? SATURDAY,
      openTime: options?.openTime ?? '11:00',
      closeTime: options?.closeTime ?? '13:00',
      closed: options?.closed ?? false,
    })
  }

  const [product] = await db
    .insert(products)
    .values({
      name: 'Pizza',
      priceInCents: 1000,
      stock: options?.stock ?? 10,
      restaurantId: restaurant.id,
    })
    .returning()

  const cookie = await loginAsAtCurrentSystemTime(customer.id)

  return { manager, customer, restaurant, product, cookie }
}

function buildOrderBody(
  productId: string,
  scheduledAt?: string | null,
  quantity = 1,
) {
  const body: {
    items: { productId: string; quantity: number }[]
    scheduledAt?: string | null
  } = {
    items: [{ productId, quantity }],
  }

  if (scheduledAt !== undefined) {
    body.scheduledAt = scheduledAt
  }

  return body
}

async function postOrder(restaurantId: string, body: unknown, cookie?: string) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  }
  if (cookie) {
    headers.cookie = cookie
  }

  return app.handle(
    new Request(`http://localhost/restaurants/${restaurantId}/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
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
    expect(await res.json()).toMatchObject({
      orderId: expect.any(String),
      scheduledAt: null,
    })

    const orderRows = await db.select().from(orders)
    expect(orderRows).toHaveLength(1)
    expect(orderRows[0].totalInCents).toBe(2000)
    expect(orderRows[0].scheduledAt).toBeNull()

    const itemRows = await db.select().from(orderItems)
    expect(itemRows).toHaveLength(1)
    expect(itemRows[0].quantity).toBe(2)
    expect(itemRows[0].priceInCents).toBe(1000)

    const [productRow] = await db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
    expect(productRow.stock).toBe(8)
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

describe('scheduled orders', () => {
  beforeEach(() => {
    setSystemTime(DEFAULT_NOW)
  })

  afterEach(() => {
    setSystemTime()
  })

  it('customer creates valid scheduled order and broadcasts scheduledAt', async () => {
    const { manager, restaurant, product, cookie } =
      await createSchedulingSetup()
    const events = await subscribeToEvents(manager.id)

    try {
      const res = await postOrder(
        restaurant.id,
        buildOrderBody(product.id, '2026-12-19T11:30:00-03:00', 2),
        cookie,
      )
      expect(res.status).toBe(201)

      const body = (await res.json()) as {
        orderId: string
        scheduledAt: string | null
      }
      expect(body).toEqual({
        orderId: expect.any(String),
        scheduledAt: '2026-12-19T11:30:00-03:00',
      })

      const orderRows = await db.select().from(orders)
      expect(orderRows).toHaveLength(1)
      expect(orderRows[0].id).toBe(body.orderId)
      expect(orderRows[0].status).toBe('pending')
      expect(orderRows[0].scheduledAt?.toISOString()).toBe(
        new Date('2026-12-19T11:30:00-03:00').toISOString(),
      )

      const itemRows = await db.select().from(orderItems)
      expect(itemRows).toHaveLength(1)
      expect(itemRows[0].quantity).toBe(2)

      const [productRow] = await db
        .select()
        .from(products)
        .where(eq(products.id, product.id))
      expect(productRow.stock).toBe(8)

      const message = await events.nextMessage()
      expect(message).toContain('event: order.created')
      const dataLine = message
        .split('\n')
        .find((line) => line.startsWith('data: '))
      if (!dataLine) {
        throw new Error('SSE message has no data line')
      }
      expect(JSON.parse(dataLine.slice('data: '.length))).toMatchObject({
        orderId: body.orderId,
        status: 'pending',
        customerName: 'Customer',
        totalInCents: 2000,
        scheduledAt: '2026-12-19T11:30:00-03:00',
      })
    } finally {
      await events.close()
    }
  })

  it('rejects scheduled order for a date other than today', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup()

    const tomorrowRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-20T11:30:00-03:00'),
      cookie,
    )
    expect(tomorrowRes.status).toBe(400)
    expect(await tomorrowRes.json()).toMatchObject({
      code: 'SCHEDULED_DATE_NOT_TODAY',
    })

    const yesterdayRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-18T11:30:00-03:00'),
      cookie,
    )
    expect(yesterdayRes.status).toBe(400)
    expect(await yesterdayRes.json()).toMatchObject({
      code: 'SCHEDULED_DATE_NOT_TODAY',
    })

    expect(await db.select().from(orders)).toHaveLength(0)
  })

  it('compares scheduled date using the canonical timezone across UTC dates', async () => {
    setSystemTime(new Date('2026-12-19T02:30:00Z')) // 2026-12-18 23:30 local
    const { restaurant, product, cookie } = await createSchedulingSetup()

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T00:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({
      code: 'SCHEDULED_DATE_NOT_TODAY',
    })
  })

  it('rejects scheduled order less than 30 minutes ahead and accepts exactly 30 minutes ahead', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      openTime: '09:00',
      closeTime: '13:00',
    })

    const tooSoonRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T10:29:59-03:00'),
      cookie,
    )
    expect(tooSoonRes.status).toBe(400)
    expect(await tooSoonRes.json()).toMatchObject({
      code: 'SCHEDULED_TOO_SOON',
    })
    expect(await db.select().from(orders)).toHaveLength(0)

    const exactRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T10:30:00-03:00'),
      cookie,
    )
    expect(exactRes.status).toBe(201)
    expect(await exactRes.json()).toEqual({
      orderId: expect.any(String),
      scheduledAt: '2026-12-19T10:30:00-03:00',
    })
  })

  it('rejects scheduled order when scheduling is disabled', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      enabled: false,
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'SCHEDULING_DISABLED' })
    expect(await db.select().from(orders)).toHaveLength(0)
  })

  it('rejects scheduled order when restaurant is manually closed', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      manuallyClosed: true,
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'RESTAURANT_CLOSED' })
  })

  it('rejects scheduled order when the day is marked closed', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      closed: true,
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'RESTAURANT_CLOSED' })
  })

  it('rejects scheduled order when there is no opening hours row for the day', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      withHours: false,
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'RESTAURANT_CLOSED' })
  })

  it('rejects scheduled order outside opening hours or at closing time', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      openTime: '11:00',
      closeTime: '13:00',
    })

    const beforeOpenRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T10:45:00-03:00'),
      cookie,
    )
    expect(beforeOpenRes.status).toBe(400)
    expect(await beforeOpenRes.json()).toMatchObject({
      code: 'RESTAURANT_CLOSED',
    })

    const closingRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T13:00:00-03:00'),
      cookie,
    )
    expect(closingRes.status).toBe(400)
    expect(await closingRes.json()).toMatchObject({
      code: 'RESTAURANT_CLOSED',
    })

    const justBeforeClosingRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T12:59:59-03:00'),
      cookie,
    )
    expect(justBeforeClosingRes.status).toBe(201)
  })

  it('rejects scheduled order when opening hours define an invalid window', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      openTime: '18:00',
      closeTime: '08:00',
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T18:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'RESTAURANT_CLOSED' })
    expect(await db.select().from(orders)).toHaveLength(0)
  })

  it('rejects with 409 when window capacity is exhausted and does not change data', async () => {
    const { customer, restaurant, product, cookie } =
      await createSchedulingSetup({ capacity: 1 })

    await db.insert(orders).values({
      customerId: customer.id,
      restaurantId: restaurant.id,
      totalInCents: 1000,
      scheduledAt: new Date('2026-12-19T11:30:00-03:00'),
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:45:00-03:00', 2),
      cookie,
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      code: 'SCHEDULING_CAPACITY_REACHED',
    })

    expect(await db.select().from(orders)).toHaveLength(1)
    expect(await db.select().from(orderItems)).toHaveLength(0)
    const [productRow] = await db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
    expect(productRow.stock).toBe(10)
  })

  it('ignores canceled orders when counting capacity for the window', async () => {
    const { customer, restaurant, product, cookie } =
      await createSchedulingSetup({ capacity: 1 })

    await db.insert(orders).values({
      customerId: customer.id,
      restaurantId: restaurant.id,
      totalInCents: 1000,
      status: 'canceled',
      scheduledAt: new Date('2026-12-19T11:30:00-03:00'),
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:45:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(201)
    expect(await db.select().from(orders)).toHaveLength(2)
  })

  it('rolls back scheduled order completely on product or stock failure', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      capacity: 2,
      stock: 1,
    })

    const invalidProductRes = await postOrder(
      restaurant.id,
      buildOrderBody('nao-existe', '2026-12-19T11:30:00-03:00'),
      cookie,
    )
    expect(invalidProductRes.status).toBe(400)
    expect(await invalidProductRes.json()).toMatchObject({
      code: 'PRODUCT_NOT_AVAILABLE',
    })
    expect(await db.select().from(orders)).toHaveLength(0)
    expect(await db.select().from(orderItems)).toHaveLength(0)

    const outOfStockRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00', 2),
      cookie,
    )
    expect(outOfStockRes.status).toBe(400)
    expect(await outOfStockRes.json()).toMatchObject({
      code: 'PRODUCT_OUT_OF_STOCK',
    })
    expect(await db.select().from(orders)).toHaveLength(0)
    expect(await db.select().from(orderItems)).toHaveLength(0)

    const [productAfterFailure] = await db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
    expect(productAfterFailure.stock).toBe(1)

    const successRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
      cookie,
    )
    expect(successRes.status).toBe(201)
  })

  it('serializes concurrent requests for the same window (one 201, one 409)', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      capacity: 1,
    })
    const body = buildOrderBody(product.id, '2026-12-19T11:30:00-03:00', 1)

    const [firstRes, secondRes] = await Promise.all([
      postOrder(restaurant.id, body, cookie),
      postOrder(restaurant.id, body, cookie),
    ])

    const statuses = [firstRes.status, secondRes.status].sort()
    expect(statuses).toEqual([201, 409])

    const conflictRes = firstRes.status === 409 ? firstRes : secondRes
    expect(await conflictRes.json()).toMatchObject({
      code: 'SCHEDULING_CAPACITY_REACHED',
    })

    expect(await db.select().from(orders)).toHaveLength(1)
    expect(await db.select().from(orderItems)).toHaveLength(1)

    const [productRow] = await db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
    expect(productRow.stock).toBe(9)
  })
})

describe('scheduled order validation order', () => {
  beforeEach(() => {
    setSystemTime(DEFAULT_NOW)
  })

  afterEach(() => {
    setSystemTime()
  })

  it('validates schema format (422) before authentication (401)', async () => {
    const { restaurant, product } = await createSchedulingSetup()

    const malformedRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, 'not-a-date'),
    )
    expect(malformedRes.status).toBe(422)
    expect(await malformedRes.json()).toEqual({ code: 'VALIDATION' })

    const withoutOffsetRes = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00'),
    )
    expect(withoutOffsetRes.status).toBe(422)
    expect(await withoutOffsetRes.json()).toEqual({ code: 'VALIDATION' })
  })

  it('validates authentication (401) before role, restaurant and business rules', async () => {
    const { restaurant, product } = await createSchedulingSetup()

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
    )
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('validates customer role (403) before restaurant existence (404)', async () => {
    const { manager, product } = await createSchedulingSetup()
    const managerCookie = await loginAsAtCurrentSystemTime(manager.id)

    const res = await postOrder(
      'nao-existe',
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
      managerCookie,
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
  })

  it('validates restaurant existence (404) before date and business rules', async () => {
    const { cookie } = await createSchedulingSetup()

    const res = await postOrder(
      'nao-existe',
      buildOrderBody('prod', '2026-12-18T11:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('validates date today before lead time, disabled and closed', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      enabled: false,
      manuallyClosed: true,
      closed: true,
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-18T23:00:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({
      code: 'SCHEDULED_DATE_NOT_TODAY',
    })
  })

  it('validates lead time before disabled and closed rules', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      enabled: false,
      manuallyClosed: true,
      closed: true,
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T10:10:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'SCHEDULED_TOO_SOON' })
  })

  it('validates disabled rule before closed rules', async () => {
    const { restaurant, product, cookie } = await createSchedulingSetup({
      enabled: false,
      manuallyClosed: true,
      closed: true,
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'SCHEDULING_DISABLED' })
  })

  it('validates capacity (409) before products and stock (400)', async () => {
    const { customer, restaurant, cookie } = await createSchedulingSetup({
      capacity: 1,
    })

    await db.insert(orders).values({
      customerId: customer.id,
      restaurantId: restaurant.id,
      totalInCents: 1000,
      scheduledAt: new Date('2026-12-19T11:30:00-03:00'),
    })

    const res = await postOrder(
      restaurant.id,
      buildOrderBody('nao-existe', '2026-12-19T11:45:00-03:00'),
      cookie,
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      code: 'SCHEDULING_CAPACITY_REACHED',
    })
  })
})

const realFetch = globalThis.fetch
type FetchInput = Parameters<typeof fetch>[0]

let trackingFetchCalls: { url: string; init?: RequestInit }[] = []

function mockTrackingFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
) {
  trackingFetchCalls = []
  globalThis.fetch = (async (input: FetchInput, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url

    trackingFetchCalls.push({ url, init })

    return handler(url, init)
  }) as unknown as typeof fetch
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

async function createTrackingSetup() {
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

  return { manager, customer, restaurant, product, cookie }
}

describe('create order delivery geocoding', () => {
  beforeEach(() => {
    clearGeocodingCache()
    mockTrackingFetch((url) => {
      throw new Error(`Unexpected fetch: ${url}`)
    })
  })

  afterEach(() => {
    clearGeocodingCache()
    globalThis.fetch = realFetch
  })

  it('accepts deliveryAddress and stores geocoded coordinates', async () => {
    const { restaurant, product, cookie } = await createTrackingSetup()

    mockTrackingFetch((url) => {
      if (url.startsWith('https://nominatim.openstreetmap.org/search')) {
        return jsonResponse([{ lat: '-23.5505', lon: '-46.6333' }])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })

    const res = await postOrder(
      restaurant.id,
      {
        ...buildOrderBody(product.id),
        deliveryAddress: 'Rua A, 123 - São Paulo',
      },
      cookie,
    )
    expect(res.status).toBe(201)

    const [orderRow] = await db.select().from(orders)
    expect(orderRow.deliveryAddress).toBe('Rua A, 123 - São Paulo')
    expect(orderRow.deliveryLatitude).toBe(-23.5505)
    expect(orderRow.deliveryLongitude).toBe(-46.6333)

    expect(trackingFetchCalls).toHaveLength(1)
    const geocodeUrl = new URL(trackingFetchCalls[0].url)
    expect(geocodeUrl.searchParams.get('format')).toBe('json')
    expect(geocodeUrl.searchParams.get('limit')).toBe('1')
    expect(geocodeUrl.searchParams.get('q')).toBe('Rua A, 123 - São Paulo')
  })

  it('does not block order creation when geocoding fails', async () => {
    const { restaurant, product, cookie } = await createTrackingSetup()

    mockTrackingFetch(() => {
      throw new Error('network down')
    })

    const res = await postOrder(
      restaurant.id,
      {
        ...buildOrderBody(product.id),
        deliveryAddress: 'Rua Inexistente, 999',
      },
      cookie,
    )
    expect(res.status).toBe(201)

    const [orderRow] = await db.select().from(orders)
    expect(orderRow.deliveryAddress).toBe('Rua Inexistente, 999')
    expect(orderRow.deliveryLatitude).toBeNull()
    expect(orderRow.deliveryLongitude).toBeNull()
    expect(trackingFetchCalls).toHaveLength(1)
  })

  it('reuses cached geocoding for repeated normalized addresses', async () => {
    const { restaurant, product, cookie } = await createTrackingSetup()

    mockTrackingFetch((url) => {
      if (url.startsWith('https://nominatim.openstreetmap.org/search')) {
        return jsonResponse([{ lat: '-23.55', lon: '-46.63' }])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })

    const firstRes = await postOrder(
      restaurant.id,
      { ...buildOrderBody(product.id), deliveryAddress: 'Rua A, 123' },
      cookie,
    )
    expect(firstRes.status).toBe(201)

    const secondRes = await postOrder(
      restaurant.id,
      { ...buildOrderBody(product.id), deliveryAddress: '  rua a,   123  ' },
      cookie,
    )
    expect(secondRes.status).toBe(201)

    expect(trackingFetchCalls).toHaveLength(1)

    const orderRows = await db.select().from(orders)
    expect(orderRows).toHaveLength(2)
    for (const row of orderRows) {
      expect(row.deliveryLatitude).toBe(-23.55)
      expect(row.deliveryLongitude).toBe(-46.63)
    }
  })

  it('does not geocode when deliveryAddress is omitted', async () => {
    const { restaurant, product, cookie } = await createTrackingSetup()

    const res = await postOrder(
      restaurant.id,
      buildOrderBody(product.id),
      cookie,
    )
    expect(res.status).toBe(201)

    const [orderRow] = await db.select().from(orders)
    expect(orderRow.deliveryAddress).toBeNull()
    expect(orderRow.deliveryLatitude).toBeNull()
    expect(orderRow.deliveryLongitude).toBeNull()
    expect(trackingFetchCalls).toHaveLength(0)
  })

  it('stores deliveryAddress and geocoded coordinates on scheduled orders', async () => {
    setSystemTime(DEFAULT_NOW)
    try {
      const { restaurant, product, cookie } = await createSchedulingSetup()

      mockTrackingFetch((url) => {
        if (url.startsWith('https://nominatim.openstreetmap.org/search')) {
          return jsonResponse([{ lat: '-23.56', lon: '-46.64' }])
        }
        throw new Error(`Unexpected fetch: ${url}`)
      })

      const res = await postOrder(
        restaurant.id,
        {
          ...buildOrderBody(product.id, '2026-12-19T11:30:00-03:00'),
          deliveryAddress: 'Rua Agendada, 10',
        },
        cookie,
      )
      expect(res.status).toBe(201)

      const [orderRow] = await db.select().from(orders)
      expect(orderRow.deliveryAddress).toBe('Rua Agendada, 10')
      expect(orderRow.deliveryLatitude).toBe(-23.56)
      expect(orderRow.deliveryLongitude).toBe(-46.64)
      expect(trackingFetchCalls).toHaveLength(1)
    } finally {
      setSystemTime()
    }
  })
})
