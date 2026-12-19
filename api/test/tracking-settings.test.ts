import { beforeEach, describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { db } from '@/db/connection'
import { restaurants } from '@/db/schema'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

async function createSetup(options?: { enabled?: boolean }) {
  const manager = await createUser({
    name: 'Manager',
    email: 'manager@example.com',
    role: 'manager',
  })
  const restaurant = await createRestaurant(manager.id, 'Restaurant')

  await db
    .update(restaurants)
    .set({
      trackingEnabled: options?.enabled ?? false,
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
    new Request('http://localhost/managed-restaurant/tracking', {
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

describe('PATCH /managed-restaurant/tracking', () => {
  it('manager toggles tracking enabled and updates updatedAt', async () => {
    const { manager, restaurant } = await createSetup({ enabled: false })
    const cookie = await loginAs(app, manager.id)

    const enableRes = await requestSettings({ enabled: true }, cookie)
    expect(enableRes.status).toBe(204)

    const enabledRestaurant = await getRestaurant(restaurant.id)
    expect(enabledRestaurant.trackingEnabled).toBe(true)
    expect(enabledRestaurant.updatedAt?.getTime()).toBeGreaterThan(
      new Date('2021-01-01T00:00:00Z').getTime(),
    )

    const disableRes = await requestSettings({ enabled: false }, cookie)
    expect(disableRes.status).toBe(204)
    expect((await getRestaurant(restaurant.id)).trackingEnabled).toBe(false)
  })

  it('allows admin to update tracking settings', async () => {
    const { restaurant } = await createSetup({ enabled: false })
    const admin = await createUser({
      name: 'Admin',
      email: 'admin@example.com',
      role: 'admin',
      restaurantId: restaurant.id,
    })
    const cookie = await loginAs(app, admin.id)

    const res = await requestSettings({ enabled: true }, cookie)
    expect(res.status).toBe(204)
    expect((await getRestaurant(restaurant.id)).trackingEnabled).toBe(true)
  })

  it('validates enabled boolean', async () => {
    const { manager, restaurant } = await createSetup({ enabled: false })
    const cookie = await loginAs(app, manager.id)

    for (const body of [{ enabled: 'yes' }, {}, { enabled: null }]) {
      const res = await requestSettings(body, cookie)
      expect(res.status).toBe(422)
      expect(await res.json()).toEqual({ code: 'VALIDATION' })
    }

    expect((await getRestaurant(restaurant.id)).trackingEnabled).toBe(false)
  })

  it('returns 401 for unauthenticated request', async () => {
    const { restaurant } = await createSetup({ enabled: false })

    const res = await requestSettings({ enabled: true })
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'UNAUTHORIZED' })

    expect((await getRestaurant(restaurant.id)).trackingEnabled).toBe(false)
  })

  it('returns 403 for customer, kitchen and delivery roles', async () => {
    const { restaurant } = await createSetup({ enabled: false })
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
      const res = await requestSettings({ enabled: true }, cookie)
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
    }

    expect((await getRestaurant(restaurant.id)).trackingEnabled).toBe(false)
  })
})
