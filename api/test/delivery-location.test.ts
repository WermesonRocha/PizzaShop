import { beforeEach, describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { db } from '@/db/connection'
import { deliveryLocations, orders, restaurants } from '@/db/schema'
import { buildApp } from '@/http/app'
import { addClient, removeClient } from '@/http/events'
import { deliveryLocationRateLimiter } from '@/http/routes/update-delivery-location'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

async function createBaseSetup(options?: {
  trackingEnabled?: boolean
  status?: 'pending' | 'processing' | 'delivering' | 'delivered'
  assignedDeliveryPersonId?: string | null
}) {
  const manager = await createUser({
    name: 'Manager',
    email: 'manager@example.com',
    role: 'manager',
  })
  const restaurant = await createRestaurant(manager.id, 'Restaurant')

  if (options?.trackingEnabled) {
    await db
      .update(restaurants)
      .set({ trackingEnabled: true })
      .where(eq(restaurants.id, restaurant.id))
  }

  const customer = await createUser({
    name: 'Customer',
    email: 'customer@example.com',
    role: 'customer',
  })

  const [order] = await db
    .insert(orders)
    .values({
      customerId: customer.id,
      restaurantId: restaurant.id,
      totalInCents: 1000,
      status: options?.status ?? 'delivering',
      assignedDeliveryPersonId: options?.assignedDeliveryPersonId ?? null,
    })
    .returning()

  return { manager, restaurant, customer, order }
}

async function requestLocation(
  orderId: string,
  body: unknown,
  cookie?: string,
) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  }
  if (cookie) {
    headers.cookie = cookie
  }

  return app.handle(
    new Request(`http://localhost/orders/${orderId}/location`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  )
}

async function getLocations(orderId: string) {
  return db
    .select()
    .from(deliveryLocations)
    .where(eq(deliveryLocations.orderId, orderId))
}

beforeEach(async () => {
  await resetDatabase()
  deliveryLocationRateLimiter.clear()
})

describe('POST /orders/:id/location', () => {
  it('accepts updates from delivery, admin and manager', async () => {
    const {
      manager,
      restaurant,
      customer,
      order: baseOrder,
    } = await createBaseSetup({
      trackingEnabled: true,
    })
    const admin = await createUser({
      name: 'Admin',
      email: 'admin@example.com',
      role: 'admin',
      restaurantId: restaurant.id,
    })
    const delivery = await createUser({
      name: 'Delivery',
      email: 'delivery@example.com',
      role: 'delivery',
      restaurantId: restaurant.id,
    })

    async function createOrder(assignedDeliveryPersonId: string | null) {
      const [order] = await db
        .insert(orders)
        .values({
          customerId: customer.id,
          restaurantId: restaurant.id,
          totalInCents: 1000,
          status: 'delivering',
          assignedDeliveryPersonId,
        })
        .returning()
      return order
    }

    const managerOrder = baseOrder
    const adminOrder = await createOrder(null)
    const deliveryOrder = await createOrder(delivery.id)

    const managerCookie = await loginAs(app, manager.id)
    const adminCookie = await loginAs(app, admin.id)
    const deliveryCookie = await loginAs(app, delivery.id)

    const managerRes = await requestLocation(
      managerOrder.id,
      { latitude: -23.55, longitude: -46.63, accuracy: 12.5 },
      managerCookie,
    )
    expect(managerRes.status).toBe(204)

    const adminRes = await requestLocation(
      adminOrder.id,
      { latitude: -23.56, longitude: -46.64 },
      adminCookie,
    )
    expect(adminRes.status).toBe(204)

    const deliveryRes = await requestLocation(
      deliveryOrder.id,
      { latitude: -23.57, longitude: -46.65, accuracy: 0 },
      deliveryCookie,
    )
    expect(deliveryRes.status).toBe(204)

    const managerRows = await getLocations(managerOrder.id)
    expect(managerRows).toHaveLength(1)
    expect(managerRows[0]).toMatchObject({
      latitude: -23.55,
      longitude: -46.63,
      accuracy: 12.5,
    })

    const adminRows = await getLocations(adminOrder.id)
    expect(adminRows).toHaveLength(1)
    expect(adminRows[0]).toMatchObject({
      latitude: -23.56,
      longitude: -46.64,
      accuracy: null,
    })

    const deliveryRows = await getLocations(deliveryOrder.id)
    expect(deliveryRows).toHaveLength(1)
    expect(deliveryRows[0]).toMatchObject({
      latitude: -23.57,
      longitude: -46.65,
      accuracy: 0,
    })
  })

  it('broadcasts order.location with the stored point', async () => {
    const { manager, restaurant, order } = await createBaseSetup({
      trackingEnabled: true,
    })
    const cookie = await loginAs(app, manager.id)

    const chunks: Uint8Array[] = []
    const controller = {
      enqueue(chunk: Uint8Array) {
        chunks.push(chunk)
      },
    } as unknown as ReadableStreamDefaultController<Uint8Array>

    addClient(restaurant.id, controller)

    try {
      const res = await requestLocation(
        order.id,
        { latitude: -23.55, longitude: -46.63, accuracy: 10 },
        cookie,
      )
      expect(res.status).toBe(204)
    } finally {
      removeClient(restaurant.id, controller)
    }

    const payload = new TextDecoder().decode(chunks[0])
    expect(payload).toContain('event: order.location')
    const dataLine = payload
      .split('\n')
      .find((line) => line.startsWith('data: '))
    if (!dataLine) {
      throw new Error('Missing data line')
    }

    const data = JSON.parse(dataLine.slice('data: '.length))
    expect(data).toMatchObject({
      orderId: order.id,
      latitude: -23.55,
      longitude: -46.63,
      accuracy: 10,
      recordedAt: expect.any(String),
    })
  })

  it('returns 403 FORBIDDEN for unauthorized roles', async () => {
    const { restaurant, order } = await createBaseSetup({
      trackingEnabled: true,
    })
    const kitchen = await createUser({
      name: 'Kitchen',
      email: 'kitchen@example.com',
      role: 'kitchen',
      restaurantId: restaurant.id,
    })
    const customer = await createUser({
      name: 'Customer 2',
      email: 'customer2@example.com',
      role: 'customer',
    })

    for (const user of [kitchen, customer]) {
      const cookie = await loginAs(app, user.id)
      const res = await requestLocation(
        order.id,
        { latitude: -23.55, longitude: -46.63 },
        cookie,
      )
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
    }

    expect(await getLocations(order.id)).toHaveLength(0)
  })

  it('returns 401 for unauthenticated requests', async () => {
    const { order } = await createBaseSetup({ trackingEnabled: true })

    const res = await requestLocation(order.id, {
      latitude: -23.55,
      longitude: -46.63,
    })
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('returns 404 for an order from another restaurant', async () => {
    const managerA = await createUser({
      name: 'Manager A',
      email: 'manager-a@example.com',
      role: 'manager',
    })
    const restaurantA = await createRestaurant(managerA.id, 'Restaurant A')
    await db
      .update(restaurants)
      .set({ trackingEnabled: true })
      .where(eq(restaurants.id, restaurantA.id))

    const { order: otherOrder } = await createBaseSetup({
      trackingEnabled: true,
    })
    const cookie = await loginAs(app, managerA.id)

    const res = await requestLocation(
      otherOrder.id,
      { latitude: -23.55, longitude: -46.63 },
      cookie,
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
    expect(await getLocations(otherOrder.id)).toHaveLength(0)
  })

  it('returns 400 ORDER_NOT_DELIVERING when status is not delivering', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: true,
      status: 'processing',
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestLocation(
      order.id,
      { latitude: -23.55, longitude: -46.63 },
      cookie,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'ORDER_NOT_DELIVERING' })
    expect(await getLocations(order.id)).toHaveLength(0)
  })

  it('returns 403 TRACKING_DISABLED when tracking is off', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: false,
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestLocation(
      order.id,
      { latitude: -23.55, longitude: -46.63 },
      cookie,
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'TRACKING_DISABLED' })
    expect(await getLocations(order.id)).toHaveLength(0)
  })

  it('returns 403 FORBIDDEN when delivery person is assigned to someone else', async () => {
    const { restaurant } = await createBaseSetup({
      trackingEnabled: true,
    })
    const assignedDelivery = await createUser({
      name: 'Assigned Delivery',
      email: 'assigned@example.com',
      role: 'delivery',
      restaurantId: restaurant.id,
    })
    const otherDelivery = await createUser({
      name: 'Other Delivery',
      email: 'other@example.com',
      role: 'delivery',
      restaurantId: restaurant.id,
    })
    const customer = await createUser({
      name: 'Customer 2',
      email: 'customer2@example.com',
      role: 'customer',
    })

    const [order] = await db
      .insert(orders)
      .values({
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
        status: 'delivering',
        assignedDeliveryPersonId: assignedDelivery.id,
      })
      .returning()

    const cookie = await loginAs(app, otherDelivery.id)
    const res = await requestLocation(
      order.id,
      { latitude: -23.55, longitude: -46.63 },
      cookie,
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
    expect(await getLocations(order.id)).toHaveLength(0)
  })

  it('rate limits updates per user and order', async () => {
    const { manager, restaurant, order } = await createBaseSetup({
      trackingEnabled: true,
    })
    const admin = await createUser({
      name: 'Admin',
      email: 'admin@example.com',
      role: 'admin',
      restaurantId: restaurant.id,
    })
    const cookie = await loginAs(app, manager.id)

    const first = await requestLocation(
      order.id,
      { latitude: -23.55, longitude: -46.63 },
      cookie,
    )
    expect(first.status).toBe(204)

    const second = await requestLocation(
      order.id,
      { latitude: -23.56, longitude: -46.64 },
      cookie,
    )
    expect(second.status).toBe(429)
    expect(await second.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' })

    const rowsAfterSecond = await getLocations(order.id)
    expect(rowsAfterSecond).toHaveLength(1)

    const adminCookie = await loginAs(app, admin.id)
    const adminRes = await requestLocation(
      order.id,
      { latitude: -23.57, longitude: -46.65 },
      adminCookie,
    )
    expect(adminRes.status).toBe(204)
    expect(await getLocations(order.id)).toHaveLength(2)
  })

  it('returns 422 VALIDATION for invalid coordinates', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: true,
    })
    const cookie = await loginAs(app, manager.id)

    const invalidBodies = [
      { latitude: 90.1, longitude: 0 },
      { latitude: -90.1, longitude: 0 },
      { latitude: 0, longitude: 180.1 },
      { latitude: 0, longitude: -180.1 },
      { latitude: 0, longitude: 0, accuracy: -1 },
      { latitude: '0', longitude: 0 },
      { latitude: 0 },
    ]

    for (const body of invalidBodies) {
      const res = await requestLocation(order.id, body, cookie)
      expect(res.status).toBe(422)
      expect(await res.json()).toEqual({ code: 'VALIDATION' })
    }

    expect(await getLocations(order.id)).toHaveLength(0)
  })
})
