import { beforeEach, describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { db } from '@/db/connection'
import { restaurants } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

async function createSetup(options?: {
  enabled?: boolean
  capacity?: number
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
      schedulingEnabled: options?.enabled ?? true,
      schedulingCapacityPerWindow: options?.capacity ?? 5,
      updatedAt: new Date('2020-01-01T00:00:00Z'),
    })
    .where(eq(restaurants.id, restaurant.id))

  return { manager, restaurant }
}

async function requestSettings(body: unknown, cookie?: string) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  }
  if (cookie) {
    headers.cookie = cookie
  }

  return app.handle(
    new Request('http://localhost/managed-restaurant/scheduling', {
      method: 'PATCH',
      headers,
      body: JSON.stringify(body),
    }),
  )
}

async function getRestaurant(restaurantId: string) {
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
  return restaurant
}

beforeEach(async () => {
  await resetDatabase()
})

describe('PATCH /managed-restaurant/scheduling', () => {
  it('manager updates enabled only and preserves capacity', async () => {
    const { manager, restaurant } = await createSetup({
      enabled: true,
      capacity: 7,
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestSettings({ enabled: false }, cookie)
    expect(res.status).toBe(204)

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(false)
    expect(updated.schedulingCapacityPerWindow).toBe(7)
    expect(updated.updatedAt?.getTime()).toBeGreaterThan(
      new Date('2021-01-01T00:00:00Z').getTime(),
    )
  })

  it('manager updates capacity only and preserves enabled', async () => {
    const { manager, restaurant } = await createSetup({
      enabled: true,
      capacity: 5,
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestSettings({ capacityPerWindow: 12 }, cookie)
    expect(res.status).toBe(204)

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(true)
    expect(updated.schedulingCapacityPerWindow).toBe(12)
  })

  it('manager updates both fields', async () => {
    const { manager, restaurant } = await createSetup({
      enabled: true,
      capacity: 5,
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestSettings(
      { enabled: false, capacityPerWindow: 20 },
      cookie,
    )
    expect(res.status).toBe(204)

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(false)
    expect(updated.schedulingCapacityPerWindow).toBe(20)
  })

  it('accepts capacity boundaries 1 and 100', async () => {
    const { manager, restaurant } = await createSetup()
    const cookie = await loginAs(app, manager.id)

    const minRes = await requestSettings({ capacityPerWindow: 1 }, cookie)
    expect(minRes.status).toBe(204)
    expect((await getRestaurant(restaurant.id)).schedulingCapacityPerWindow).toBe(
      1,
    )

    const maxRes = await requestSettings({ capacityPerWindow: 100 }, cookie)
    expect(maxRes.status).toBe(204)
    expect(
      (await getRestaurant(restaurant.id)).schedulingCapacityPerWindow,
    ).toBe(100)
  })

  it('validates capacity between 1 and 100 as integer', async () => {
    const { manager, restaurant } = await createSetup({
      enabled: true,
      capacity: 5,
    })
    const cookie = await loginAs(app, manager.id)

    for (const capacityPerWindow of [0, 101, -1, 1.5, '5']) {
      const res = await requestSettings({ capacityPerWindow }, cookie)
      expect(res.status).toBe(422)
      expect(await res.json()).toEqual({ code: 'VALIDATION' })
    }

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(true)
    expect(updated.schedulingCapacityPerWindow).toBe(5)
  })

  it('validates enabled type', async () => {
    const { manager } = await createSetup()
    const cookie = await loginAs(app, manager.id)

    const res = await requestSettings({ enabled: 'yes' }, cookie)
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ code: 'VALIDATION' })
  })

  it('returns 400 for empty body', async () => {
    const { manager, restaurant } = await createSetup({
      enabled: true,
      capacity: 5,
    })
    const cookie = await loginAs(app, manager.id)

    const res = await requestSettings({}, cookie)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'BAD_REQUEST' })

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(true)
    expect(updated.schedulingCapacityPerWindow).toBe(5)
  })

  it('returns 401 for unauthenticated request', async () => {
    const { restaurant } = await createSetup()

    const res = await requestSettings({ enabled: false })
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'UNAUTHORIZED' })

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(true)
  })

  it('returns 403 for customer, kitchen and delivery roles', async () => {
    const { restaurant } = await createSetup({ enabled: true, capacity: 5 })
    const customer = await createUser({
      name: 'Customer',
      email: 'customer@example.com',
      role: 'customer',
    })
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

    for (const user of [customer, kitchen, delivery]) {
      const cookie = await loginAs(app, user.id)
      const res = await requestSettings({ enabled: false }, cookie)
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
    }

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(true)
  })

  it('allows admin to update scheduling settings', async () => {
    const { restaurant } = await createSetup({ enabled: true, capacity: 5 })
    const admin = await createUser({
      name: 'Admin',
      email: 'admin@example.com',
      role: 'admin',
      restaurantId: restaurant.id,
    })
    const cookie = await loginAs(app, admin.id)

    const res = await requestSettings(
      { enabled: false, capacityPerWindow: 9 },
      cookie,
    )
    expect(res.status).toBe(204)

    const updated = await getRestaurant(restaurant.id)
    expect(updated.schedulingEnabled).toBe(false)
    expect(updated.schedulingCapacityPerWindow).toBe(9)
  })
})
