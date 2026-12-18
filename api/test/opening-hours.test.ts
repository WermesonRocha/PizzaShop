import { beforeEach, describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

describe('opening hours', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('returns 7 default days for manager', async () => {
    const manager = await createUser({ name: 'G', email: 'g@example.com', role: 'manager' })
    await createRestaurant(manager.id)
    const cookie = await loginAs(app, manager.id)
    const res = await app.handle(new Request('http://localhost/opening-hours', { headers: { cookie } }))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { hours: { dayOfWeek: number }[]; status: string }
    expect(body.hours).toHaveLength(7)
    expect(body.hours.map((h) => h.dayOfWeek)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('returns 401 without cookie', async () => {
    const res = await app.handle(new Request('http://localhost/opening-hours'))
    expect(res.status).toBe(401)
  })

  it('returns 401 for customer', async () => {
    const customer = await createUser({ name: 'C', email: 'c@example.com', role: 'customer' })
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(new Request('http://localhost/opening-hours', { headers: { cookie } }))
    expect(res.status).toBe(401)
  })

  it('updates hours and manual closed', async () => {
    const manager = await createUser({ name: 'G2', email: 'g2@example.com', role: 'manager' })
    await createRestaurant(manager.id)
    const cookie = await loginAs(app, manager.id)
    const hours = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      openTime: '09:00',
      closeTime: '18:00',
      closed: i === 0,
    }))
    const putRes = await app.handle(
      new Request('http://localhost/opening-hours', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ isManuallyClosed: true, hours }),
      }),
    )
    expect(putRes.status).toBe(204)

    const getRes = await app.handle(new Request('http://localhost/opening-hours', { headers: { cookie } }))
    const body = (await getRes.json()) as { isManuallyClosed: boolean; hours: { openTime: string; closed: boolean }[] }
    expect(body.isManuallyClosed).toBe(true)
    expect(body.hours[1].openTime).toBe('09:00')
    expect(body.hours[0].closed).toBe(true)
  })

  it('rejects invalid time format', async () => {
    const manager = await createUser({ name: 'G3', email: 'g3@example.com', role: 'manager' })
    await createRestaurant(manager.id)
    const cookie = await loginAs(app, manager.id)
    const hours = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      openTime: '9:00',
      closeTime: '18:00',
      closed: false,
    }))
    const res = await app.handle(
      new Request('http://localhost/opening-hours', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ hours }),
      }),
    )
    expect(res.status).toBe(422)
  })
})