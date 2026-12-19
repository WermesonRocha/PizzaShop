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
import { orders, restaurantOpeningHours, restaurants } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'

const app = buildApp()

const TODAY = '2026-12-19'
const SATURDAY = 6
// 10:00 em America/Sao_Paulo (-03:00)
const DEFAULT_NOW = new Date('2026-12-19T13:00:00Z')

async function createSchedulingRestaurant(options?: {
  enabled?: boolean
  capacity?: number
  openTime?: string
  closeTime?: string
  closed?: boolean
  withHours?: boolean
  dayOfWeek?: number
  email?: string
}) {
  const manager = await createUser({
    name: 'Manager',
    email: options?.email ?? 'manager@example.com',
    role: 'manager',
  })
  const restaurant = await createRestaurant(manager.id, 'Restaurant')

  await db
    .update(restaurants)
    .set({
      schedulingEnabled: options?.enabled ?? true,
      schedulingCapacityPerWindow: options?.capacity ?? 5,
    })
    .where(eq(restaurants.id, restaurant.id))

  if (options?.withHours !== false) {
    await db.insert(restaurantOpeningHours).values({
      restaurantId: restaurant.id,
      dayOfWeek: options?.dayOfWeek ?? SATURDAY,
      openTime: options?.openTime ?? '11:00',
      closeTime: options?.closeTime ?? '12:10',
      closed: options?.closed ?? false,
    })
  }

  return restaurant
}

async function requestAvailability(restaurantId: string, date: string) {
  return app.handle(
    new Request(
      `http://localhost/restaurants/${restaurantId}/scheduling-availability?date=${date}`,
    ),
  )
}

beforeEach(async () => {
  await resetDatabase()
  setSystemTime(DEFAULT_NOW)
})

afterEach(() => {
  setSystemTime()
})

describe('GET /restaurants/:restaurantId/scheduling-availability', () => {
  it('returns 404 for nonexistent restaurant', async () => {
    const res = await requestAvailability('nao-existe', TODAY)
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns 422 for invalid date', async () => {
    const restaurant = await createSchedulingRestaurant()
    const res = await requestAvailability(restaurant.id, '2026-02-30')
    expect(res.status).toBe(422)
    expect(await res.json()).toMatchObject({ code: 'VALIDATION' })
  })

  it('returns enabled false and no windows when scheduling is disabled', async () => {
    const restaurant = await createSchedulingRestaurant({ enabled: false })
    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ enabled: false, windows: [] })
  })

  it('returns no windows when manually closed', async () => {
    const restaurant = await createSchedulingRestaurant()
    await db
      .update(restaurants)
      .set({ isManuallyClosed: true })
      .where(eq(restaurants.id, restaurant.id))
    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ enabled: true, windows: [] })
  })

  it('returns no windows when the day is closed', async () => {
    const restaurant = await createSchedulingRestaurant({ closed: true })
    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ enabled: true, windows: [] })
  })

  it('returns no windows when there is no opening hours row for the day', async () => {
    const restaurant = await createSchedulingRestaurant({ withHours: false })
    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ enabled: true, windows: [] })
  })

  it('returns no windows when closeTime <= openTime', async () => {
    const restaurant = await createSchedulingRestaurant({
      openTime: '18:00',
      closeTime: '08:00',
    })
    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ enabled: true, windows: [] })
  })

  it('returns real enabled and no windows for a date other than today', async () => {
    const enabledRestaurant = await createSchedulingRestaurant({
      enabled: true,
      email: 'manager1@example.com',
    })
    const disabledRestaurant = await createSchedulingRestaurant({
      enabled: false,
      email: 'manager2@example.com',
    })

    const enabledRes = await requestAvailability(
      enabledRestaurant.id,
      '2026-12-20',
    )
    expect(enabledRes.status).toBe(200)
    expect(await enabledRes.json()).toEqual({ enabled: true, windows: [] })

    const disabledRes = await requestAvailability(
      disabledRestaurant.id,
      '2026-12-20',
    )
    expect(disabledRes.status).toBe(200)
    expect(await disabledRes.json()).toEqual({ enabled: false, windows: [] })
  })

  it('generates 30-minute windows aligned to openTime with a partial last window', async () => {
    const restaurant = await createSchedulingRestaurant({
      openTime: '11:00',
      closeTime: '12:10',
      capacity: 4,
    })
    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)

    expect(await res.json()).toEqual({
      enabled: true,
      windows: [
        {
          start: '2026-12-19T11:00:00-03:00',
          end: '2026-12-19T11:30:00-03:00',
          capacity: 4,
          booked: 0,
          available: 4,
        },
        {
          start: '2026-12-19T11:30:00-03:00',
          end: '2026-12-19T12:00:00-03:00',
          capacity: 4,
          booked: 0,
          available: 4,
        },
        {
          start: '2026-12-19T12:00:00-03:00',
          end: '2026-12-19T12:10:00-03:00',
          capacity: 4,
          booked: 0,
          available: 4,
        },
      ],
    })
  })

  it('counts non-canceled orders in half-open [start, end) windows', async () => {
    const restaurant = await createSchedulingRestaurant({
      openTime: '12:00',
      closeTime: '13:00',
      capacity: 3,
      email: 'manager1@example.com',
    })
    const otherRestaurant = await createSchedulingRestaurant({
      openTime: '12:00',
      closeTime: '13:00',
      email: 'manager2@example.com',
    })
    const customer = await createUser({
      name: 'Customer',
      email: 'customer@example.com',
      role: 'customer',
    })

    await db.insert(orders).values([
      {
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
        scheduledAt: new Date('2026-12-19T12:00:00-03:00'),
      },
      {
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
        scheduledAt: new Date('2026-12-19T12:29:59-03:00'),
      },
      {
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
        scheduledAt: new Date('2026-12-19T12:30:00-03:00'),
      },
      {
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
        status: 'canceled',
        scheduledAt: new Date('2026-12-19T12:00:00-03:00'),
      },
      {
        customerId: customer.id,
        restaurantId: otherRestaurant.id,
        totalInCents: 1000,
        scheduledAt: new Date('2026-12-19T12:00:00-03:00'),
      },
      {
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
      },
    ])

    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)

    expect(await res.json()).toEqual({
      enabled: true,
      windows: [
        {
          start: '2026-12-19T12:00:00-03:00',
          end: '2026-12-19T12:30:00-03:00',
          capacity: 3,
          booked: 2,
          available: 1,
        },
        {
          start: '2026-12-19T12:30:00-03:00',
          end: '2026-12-19T13:00:00-03:00',
          capacity: 3,
          booked: 1,
          available: 2,
        },
      ],
    })
  })

  it('returns only windows with end > now + 30 minutes', async () => {
    // 11:30 local => cutoff 12:00 local
    setSystemTime(new Date('2026-12-19T14:30:00Z'))
    const restaurant = await createSchedulingRestaurant({
      openTime: '11:00',
      closeTime: '13:00',
    })

    const res = await requestAvailability(restaurant.id, TODAY)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      enabled: boolean
      windows: { start: string; end: string }[]
    }
    expect(body.enabled).toBe(true)
    expect(body.windows.map((window) => window.start)).toEqual([
      '2026-12-19T12:00:00-03:00',
      '2026-12-19T12:30:00-03:00',
    ])
  })

  it('rate limits by IP, restaurant and date with 429', async () => {
    const restaurant = await createSchedulingRestaurant()

    let rateLimitedBody: unknown = null
    for (let i = 0; i < 61; i++) {
      const res = await requestAvailability(restaurant.id, TODAY)
      if (res.status === 429) {
        rateLimitedBody = await res.json()
        break
      }
      expect(res.status).toBe(200)
    }

    expect(rateLimitedBody).not.toBeNull()
    expect(rateLimitedBody).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    })
  })
})
