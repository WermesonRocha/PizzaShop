import { describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'
import { createRestaurant, createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

describe('events (SSE)', () => {
  it('returns 401 without cookie', async () => {
    const res = await app.handle(new Request('http://localhost/events'))
    expect(res.status).toBe(401)
  })

  it('returns 401 for customer', async () => {
    const { resetDatabase } = await import('./helpers/db')
    await resetDatabase()
    const customer = await createUser({ name: 'C', email: 'c@example.com', role: 'customer' })
    const cookie = await loginAs(app, customer.id)
    const res = await app.handle(new Request('http://localhost/events', { headers: { cookie } }))
    expect(res.status).toBe(401)
  })

  it('returns 200 text/event-stream for manager', async () => {
    const { resetDatabase, createRestaurant } = await import('./helpers/db')
    await resetDatabase()
    const manager = await createUser({ name: 'G', email: 'g@example.com', role: 'manager' })
    await createRestaurant(manager.id)
    const cookie = await loginAs(app, manager.id)
    const controller = new AbortController()
    const res = await app.handle(
      new Request('http://localhost/events', { headers: { cookie }, signal: controller.signal }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    controller.abort()
  })
})