import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { db } from '@/db/connection'
import { deliveryLocations, orders, restaurants } from '@/db/schema'
import { buildApp } from '@/http/app'
import {
  clearGeocodingCache,
  haversineDistanceKm,
} from '@/http/routes/get-order-tracking'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()
const realFetch = globalThis.fetch
type FetchInput = Parameters<typeof fetch>[0]

type FetchCall = {
  url: string
  init?: RequestInit
}

let fetchCalls: FetchCall[] = []

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function mockFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
) {
  fetchCalls = []
  globalThis.fetch = (async (input: FetchInput, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url

    fetchCalls.push({ url, init })

    return handler(url, init)
  }) as unknown as typeof fetch
}

function countFetchCalls(prefix: string) {
  return fetchCalls.filter((call) => call.url.startsWith(prefix)).length
}

async function createBaseSetup(options?: {
  trackingEnabled?: boolean
  status?: 'pending' | 'processing' | 'delivering' | 'delivered'
  order?: Partial<typeof orders.$inferInsert>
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
      ...options?.order,
    })
    .returning()

  return { manager, restaurant, customer, order }
}

async function insertPoint(
  orderId: string,
  point: {
    latitude: number
    longitude: number
    accuracy?: number | null
    recordedAt: Date
  },
) {
  await db.insert(deliveryLocations).values({
    orderId,
    latitude: point.latitude,
    longitude: point.longitude,
    accuracy: point.accuracy ?? null,
    recordedAt: point.recordedAt,
  })
}

async function requestTracking(orderId: string, cookie?: string) {
  const headers: Record<string, string> = {}

  if (cookie) {
    headers.cookie = cookie
  }

  return app.handle(
    new Request(`http://localhost/orders/${orderId}/tracking`, {
      method: 'GET',
      headers,
    }),
  )
}

beforeEach(async () => {
  await resetDatabase()
  clearGeocodingCache()
  fetchCalls = []
  globalThis.fetch = (async (input: FetchInput) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url

    throw new Error(`Unexpected fetch: ${url}`)
  }) as unknown as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('GET /orders/:id/tracking', () => {
  it('returns the complete tracking payload with ordered trajectory and route ETA', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: true,
      order: {
        deliveryLatitude: -23.55,
        deliveryLongitude: -46.63,
        deliveryAddress: 'Rua A, 123',
      },
    })
    const cookie = await loginAs(app, manager.id)

    const earliest = {
      latitude: -23.54,
      longitude: -46.62,
      accuracy: 15,
      recordedAt: new Date('2026-12-19T12:00:00.000Z'),
    }
    const middle = {
      latitude: -23.55,
      longitude: -46.63,
      accuracy: 10,
      recordedAt: new Date('2026-12-19T12:05:00.000Z'),
    }
    const latest = {
      latitude: -23.56,
      longitude: -46.64,
      accuracy: 8.5,
      recordedAt: new Date('2026-12-19T12:10:00.000Z'),
    }

    // Insert out of chronological order to prove the response is sorted.
    await insertPoint(order.id, latest)
    await insertPoint(order.id, earliest)
    await insertPoint(order.id, middle)

    mockFetch((url) => {
      if (url.startsWith('https://router.project-osrm.org/route/v1/driving')) {
        return jsonResponse({ routes: [{ duration: 600 }] })
      }

      throw new Error(`Unexpected fetch: ${url}`)
    })

    const res = await requestTracking(order.id, cookie)
    expect(res.status).toBe(200)

    expect(await res.json()).toEqual({
      orderId: order.id,
      status: 'delivering',
      trackingEnabled: true,
      deliveryLocation: {
        latitude: latest.latitude,
        longitude: latest.longitude,
        accuracy: latest.accuracy,
        recordedAt: latest.recordedAt.toISOString(),
      },
      customerLocation: {
        latitude: -23.55,
        longitude: -46.63,
      },
      trajectory: [earliest, middle, latest].map((point) => ({
        latitude: point.latitude,
        longitude: point.longitude,
        recordedAt: point.recordedAt.toISOString(),
      })),
      etaMinutes: 10,
    })

    expect(fetchCalls).toHaveLength(1)
    expect(fetchCalls[0].url).toBe(
      'https://router.project-osrm.org/route/v1/driving/-46.64,-23.56;-46.63,-23.55?overview=false',
    )
  })

  it('allows admin, manager, kitchen and delivery staff of the same restaurant', async () => {
    const { manager, restaurant, order } = await createBaseSetup()

    const users = [
      manager,
      await createUser({
        name: 'Admin',
        email: 'admin@example.com',
        role: 'admin',
        restaurantId: restaurant.id,
      }),
      await createUser({
        name: 'Kitchen',
        email: 'kitchen@example.com',
        role: 'kitchen',
        restaurantId: restaurant.id,
      }),
      await createUser({
        name: 'Delivery',
        email: 'delivery@example.com',
        role: 'delivery',
        restaurantId: restaurant.id,
      }),
    ]

    for (const user of users) {
      const cookie = await loginAs(app, user.id)
      const res = await requestTracking(order.id, cookie)

      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({
        orderId: order.id,
        trackingEnabled: false,
      })
    }
  })

  it('returns 403 FORBIDDEN for customer role and 401 for unauthenticated requests', async () => {
    const { customer, order } = await createBaseSetup({
      trackingEnabled: true,
    })
    const customerCookie = await loginAs(app, customer.id)

    const forbiddenRes = await requestTracking(order.id, customerCookie)
    expect(forbiddenRes.status).toBe(403)
    expect(await forbiddenRes.json()).toMatchObject({ code: 'FORBIDDEN' })

    const unauthenticatedRes = await requestTracking(order.id)
    expect(unauthenticatedRes.status).toBe(401)
    expect(await unauthenticatedRes.json()).toMatchObject({
      code: 'UNAUTHORIZED',
    })
  })

  it('returns 404 for orders from another restaurant or missing orders', async () => {
    const otherManager = await createUser({
      name: 'Other Manager',
      email: 'other-manager@example.com',
      role: 'manager',
    })
    await createRestaurant(otherManager.id, 'Other Restaurant')

    const { order } = await createBaseSetup({ trackingEnabled: true })
    const cookie = await loginAs(app, otherManager.id)

    const otherTenantRes = await requestTracking(order.id, cookie)
    expect(otherTenantRes.status).toBe(404)
    expect(await otherTenantRes.json()).toMatchObject({ code: 'NOT_FOUND' })

    const missingRes = await requestTracking('missing-order', cookie)
    expect(missingRes.status).toBe(404)
    expect(await missingRes.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns empty tracking data when tracking is disabled', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: false,
      order: {
        deliveryLatitude: -23.55,
        deliveryLongitude: -46.63,
      },
    })
    const cookie = await loginAs(app, manager.id)

    await insertPoint(order.id, {
      latitude: -23.56,
      longitude: -46.64,
      accuracy: 5,
      recordedAt: new Date('2026-12-19T12:10:00.000Z'),
    })

    const res = await requestTracking(order.id, cookie)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      orderId: order.id,
      status: 'delivering',
      trackingEnabled: false,
      deliveryLocation: null,
      customerLocation: {
        latitude: -23.55,
        longitude: -46.63,
      },
      trajectory: [],
      etaMinutes: null,
    })
    expect(fetchCalls).toHaveLength(0)
  })

  it('returns null customerLocation and etaMinutes when customer coordinates are missing', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: true,
    })
    const cookie = await loginAs(app, manager.id)

    const point = {
      latitude: -23.56,
      longitude: -46.64,
      accuracy: 7,
      recordedAt: new Date('2026-12-19T12:10:00.000Z'),
    }
    await insertPoint(order.id, point)

    const res = await requestTracking(order.id, cookie)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      orderId: order.id,
      status: 'delivering',
      trackingEnabled: true,
      deliveryLocation: {
        latitude: point.latitude,
        longitude: point.longitude,
        accuracy: point.accuracy,
        recordedAt: point.recordedAt.toISOString(),
      },
      customerLocation: null,
      trajectory: [
        {
          latitude: point.latitude,
          longitude: point.longitude,
          recordedAt: point.recordedAt.toISOString(),
        },
      ],
      etaMinutes: null,
    })
    expect(fetchCalls).toHaveLength(0)
  })

  it('returns null deliveryLocation and etaMinutes when there are no delivery points', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: true,
      order: {
        deliveryLatitude: -23.55,
        deliveryLongitude: -46.63,
      },
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestTracking(order.id, cookie)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      orderId: order.id,
      status: 'delivering',
      trackingEnabled: true,
      deliveryLocation: null,
      customerLocation: {
        latitude: -23.55,
        longitude: -46.63,
      },
      trajectory: [],
      etaMinutes: null,
    })
    expect(fetchCalls).toHaveLength(0)
  })

  it('falls back to Haversine ETA when the route service fails', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: true,
      order: {
        deliveryLatitude: -23.55,
        deliveryLongitude: -46.63,
      },
    })
    const cookie = await loginAs(app, manager.id)

    const deliveryPoint = {
      latitude: -23.56,
      longitude: -46.64,
      accuracy: 5,
      recordedAt: new Date('2026-12-19T12:10:00.000Z'),
    }
    await insertPoint(order.id, deliveryPoint)

    mockFetch(() => {
      throw new Error('route service unavailable')
    })

    const distanceKm = haversineDistanceKm(
      {
        latitude: deliveryPoint.latitude,
        longitude: deliveryPoint.longitude,
      },
      { latitude: -23.55, longitude: -46.63 },
    )
    const expectedEta = Math.max(1, Math.round((distanceKm / 20) * 60))

    const res = await requestTracking(order.id, cookie)
    expect(res.status).toBe(200)

    const body = (await res.json()) as { etaMinutes: number | null }
    expect(body.etaMinutes).toBe(expectedEta)
    expect(countFetchCalls('https://router.project-osrm.org/')).toBe(1)
  })

  it('geocodes the delivery address on first tracking query and caches the result', async () => {
    const { manager, restaurant, customer, order } = await createBaseSetup({
      trackingEnabled: true,
      order: {
        deliveryAddress: 'Rua Teste, 100',
      },
    })
    const cookie = await loginAs(app, manager.id)

    const deliveryPoint = {
      latitude: -23.56,
      longitude: -46.64,
      accuracy: 5,
      recordedAt: new Date('2026-12-19T12:10:00.000Z'),
    }
    await insertPoint(order.id, deliveryPoint)

    mockFetch((url) => {
      if (url.startsWith('https://nominatim.openstreetmap.org/search')) {
        return jsonResponse([{ lat: '-23.55', lon: '-46.63' }])
      }

      if (url.startsWith('https://router.project-osrm.org/route/v1/driving')) {
        return jsonResponse({ routes: [{ duration: 300 }] })
      }

      throw new Error(`Unexpected fetch: ${url}`)
    })

    const firstRes = await requestTracking(order.id, cookie)
    expect(firstRes.status).toBe(200)
    expect(await firstRes.json()).toMatchObject({
      orderId: order.id,
      customerLocation: { latitude: -23.55, longitude: -46.63 },
      etaMinutes: 5,
    })

    const [updatedOrder] = await db
      .select({
        deliveryLatitude: orders.deliveryLatitude,
        deliveryLongitude: orders.deliveryLongitude,
      })
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(updatedOrder).toEqual({
      deliveryLatitude: -23.55,
      deliveryLongitude: -46.63,
    })

    const geocodeCallsAfterFirst = countFetchCalls(
      'https://nominatim.openstreetmap.org/search',
    )
    expect(geocodeCallsAfterFirst).toBe(1)

    const secondOrder = await db
      .insert(orders)
      .values({
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
        status: 'delivering',
        deliveryAddress: '  RUA TESTE,  100 ',
      })
      .returning()
      .then((rows) => rows[0])

    const secondRes = await requestTracking(secondOrder.id, cookie)
    expect(secondRes.status).toBe(200)
    expect(await secondRes.json()).toMatchObject({
      orderId: secondOrder.id,
      customerLocation: { latitude: -23.55, longitude: -46.63 },
      etaMinutes: null,
    })
    expect(countFetchCalls('https://nominatim.openstreetmap.org/search')).toBe(
      1,
    )

    const [secondUpdatedOrder] = await db
      .select({
        deliveryLatitude: orders.deliveryLatitude,
        deliveryLongitude: orders.deliveryLongitude,
      })
      .from(orders)
      .where(eq(orders.id, secondOrder.id))
    expect(secondUpdatedOrder).toEqual({
      deliveryLatitude: -23.55,
      deliveryLongitude: -46.63,
    })
  })

  it('keeps the request successful when geocoding fails', async () => {
    const { manager, order } = await createBaseSetup({
      trackingEnabled: true,
      order: {
        deliveryAddress: 'Rua Inexistente, 999',
      },
    })
    const cookie = await loginAs(app, manager.id)

    const point = {
      latitude: -23.56,
      longitude: -46.64,
      accuracy: 5,
      recordedAt: new Date('2026-12-19T12:10:00.000Z'),
    }
    await insertPoint(order.id, point)

    mockFetch((url) => {
      if (url.startsWith('https://nominatim.openstreetmap.org/search')) {
        return jsonResponse({ error: 'unavailable' }, 503)
      }

      throw new Error(`Unexpected fetch: ${url}`)
    })

    const res = await requestTracking(order.id, cookie)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      orderId: order.id,
      trackingEnabled: true,
      customerLocation: null,
      etaMinutes: null,
      deliveryLocation: {
        latitude: point.latitude,
        longitude: point.longitude,
        accuracy: point.accuracy,
        recordedAt: point.recordedAt.toISOString(),
      },
    })

    expect(countFetchCalls('https://nominatim.openstreetmap.org/search')).toBe(
      1,
    )
    expect(countFetchCalls('https://router.project-osrm.org/')).toBe(0)

    const [storedOrder] = await db
      .select({
        deliveryAddress: orders.deliveryAddress,
        deliveryLatitude: orders.deliveryLatitude,
        deliveryLongitude: orders.deliveryLongitude,
      })
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(storedOrder).toEqual({
      deliveryAddress: 'Rua Inexistente, 999',
      deliveryLatitude: null,
      deliveryLongitude: null,
    })
  })
})
