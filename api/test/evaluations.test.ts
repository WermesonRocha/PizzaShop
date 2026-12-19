import { beforeEach, describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'
import { db } from '@/db/connection'
import { evaluations } from '@/db/schema'
import { createUser, createRestaurant, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()

type EvaluationStatus = 'published' | 'hidden'

type EvaluationItem = {
  id: string
  customerId: string | null
  restaurantId: string | null
  rate: number
  comment: string | null
  response: string | null
  respondedAt: string | null
  status: EvaluationStatus
  featured: boolean
  createdAt: string | null
  updatedAt: string
  customerName: string | null
}

type EvaluationsBody = {
  evaluations: EvaluationItem[]
  meta: {
    pageIndex: number
    perPage: number
    totalCount: number
    totalEvaluations: number
    averageRating: number
    respondedCount: number
  }
}

const EVALUATION_KEYS = [
  'comment',
  'createdAt',
  'customerId',
  'customerName',
  'featured',
  'id',
  'rate',
  'respondedAt',
  'response',
  'restaurantId',
  'status',
  'updatedAt',
].sort()

let emailSequence = 0

function nextEmail(label: string): string {
  emailSequence += 1
  return `${label}-${emailSequence}@example.com`
}

async function setupRestaurant(prefix = 'Pizzaria') {
  const manager = await createUser({
    name: `${prefix} Manager`,
    email: nextEmail('manager'),
    role: 'manager',
  })
  const restaurant = await createRestaurant(manager.id, prefix)
  const cookie = await loginAs(app, manager.id)

  return { manager, restaurant, cookie }
}

async function createCustomer(name: string) {
  return createUser({
    name,
    email: nextEmail('customer'),
    role: 'customer',
  })
}

type EvaluationOverrides = Omit<typeof evaluations.$inferInsert, 'rate'> & {
  rate?: number
}

async function insertEvaluation(input: EvaluationOverrides) {
  const [evaluation] = await db
    .insert(evaluations)
    .values({ rate: 5, ...input })
    .returning()

  return evaluation
}

function requestEvaluations(
  cookie: string | null,
  query = '',
): Promise<Response> {
  return app.handle(
    new Request(`http://localhost/evaluations${query}`, {
      headers: cookie ? { cookie } : {},
    }),
  )
}

async function getEvaluationsBody(
  cookie: string | null,
  query = '',
): Promise<EvaluationsBody> {
  const response = await requestEvaluations(cookie, query)
  expect(response.status).toBe(200)

  return (await response.json()) as EvaluationsBody
}

beforeEach(async () => {
  await resetDatabase()
})

describe('GET /evaluations', () => {
  it('returns the evaluations page and global meta with the full contract', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const customer = await createCustomer('Ana')
    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      rate: 4,
      comment: 'Boa pizza',
      response: 'Obrigado!',
      respondedAt: new Date(),
      status: 'published',
      featured: true,
    })

    const body = await getEvaluationsBody(cookie)

    expect(Object.keys(body).sort()).toEqual(['evaluations', 'meta'])
    expect(body.evaluations).toHaveLength(1)

    const [item] = body.evaluations
    expect(Object.keys(item).sort()).toEqual(EVALUATION_KEYS)
    expect(item).toMatchObject({
      id: evaluation.id,
      customerId: customer.id,
      restaurantId: restaurant.id,
      rate: 4,
      comment: 'Boa pizza',
      response: 'Obrigado!',
      status: 'published',
      featured: true,
      customerName: 'Ana',
    })
    expect(item.respondedAt).not.toBeNull()
    expect(item.createdAt).not.toBeNull()

    for (const sensitiveKey of ['email', 'phone', 'role']) {
      expect(item).not.toHaveProperty(sensitiveKey)
    }

    expect(body.meta).toEqual({
      pageIndex: 0,
      perPage: 10,
      totalCount: 1,
      totalEvaluations: 1,
      averageRating: 4,
      respondedCount: 1,
    })
  })

  it('defaults pageIndex to 0 and accepts pageIndex=0', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    await insertEvaluation({ restaurantId: restaurant.id })

    const withoutQuery = await getEvaluationsBody(cookie)
    const explicitZero = await getEvaluationsBody(cookie, '?pageIndex=0')

    expect(withoutQuery.meta.pageIndex).toBe(0)
    expect(explicitZero.meta.pageIndex).toBe(0)
    expect(explicitZero.evaluations.map((item) => item.id)).toEqual(
      withoutQuery.evaluations.map((item) => item.id),
    )
  })

  for (const pageIndex of ['-1', '1.5', '10001', 'Infinity']) {
    it(`returns 400 for pageIndex=${pageIndex}`, async () => {
      const { cookie } = await setupRestaurant()

      const response = await requestEvaluations(
        cookie,
        `?pageIndex=${pageIndex}`,
      )

      expect(response.status).toBe(400)
      const body = (await response.json()) as {
        code: string
        message: string
      }
      expect(body).toMatchObject({ code: 'BAD_REQUEST' })
      expect(typeof body.message).toBe('string')
    })
  }

  it('returns 422 VALIDATION without details for pageIndex=abc', async () => {
    const { cookie } = await setupRestaurant()

    const response = await requestEvaluations(cookie, '?pageIndex=abc')

    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({ code: 'VALIDATION' })
  })

  for (const query of [
    '?status=foo',
    '?status=',
    '?perPage=20',
    '?restaurantId=qualquer-loja',
    '?pageIndex=0&perPage=20',
  ]) {
    it(`returns 422 VALIDATION for unsupported query "${query}"`, async () => {
      const { cookie } = await setupRestaurant()

      const response = await requestEvaluations(cookie, query)

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({ code: 'VALIDATION' })
    })
  }

  it('paginates 10 per page and returns pageIndex=2', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const baseDate = Date.UTC(2026, 0, 1, 12, 0, 0)
    const rows = await db
      .insert(evaluations)
      .values(
        Array.from({ length: 25 }, (_, index) => ({
          restaurantId: restaurant.id,
          rate: 5,
          createdAt: new Date(baseDate + index * 60_000),
        })),
      )
      .returning()

    const expectedIds = [...rows]
      .sort(
        (a, b) =>
          (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime(),
      )
      .map((row) => row.id)

    const page0 = await getEvaluationsBody(cookie)
    expect(page0.meta).toMatchObject({
      pageIndex: 0,
      perPage: 10,
      totalCount: 25,
      totalEvaluations: 25,
    })
    expect(page0.evaluations.map((item) => item.id)).toEqual(
      expectedIds.slice(0, 10),
    )

    const page1 = await getEvaluationsBody(cookie, '?pageIndex=1')
    expect(page1.meta.pageIndex).toBe(1)
    expect(page1.evaluations.map((item) => item.id)).toEqual(
      expectedIds.slice(10, 20),
    )

    const page2 = await getEvaluationsBody(cookie, '?pageIndex=2')
    expect(page2.meta.pageIndex).toBe(2)
    expect(page2.evaluations).toHaveLength(5)
    expect(page2.evaluations.map((item) => item.id)).toEqual(
      expectedIds.slice(20, 30),
    )
  })

  it('orders by featured desc, createdAt desc nulls last, id desc', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const customer = await createCustomer('Ana')
    const older = new Date('2026-01-01T10:00:00Z')
    const middle = new Date('2026-01-02T10:00:00Z')
    const newer = new Date('2026-01-03T10:00:00Z')

    const featuredOlder = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: older,
      featured: true,
    })
    const newest = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: newer,
    })
    const middleDate = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: middle,
    })
    const withoutDate = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: null,
    })

    const body = await getEvaluationsBody(cookie)

    expect(body.evaluations.map((item) => item.id)).toEqual([
      featuredOlder.id,
      newest.id,
      middleDate.id,
      withoutDate.id,
    ])
  })

  it('breaks createdAt ties deterministically by id desc', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const sameDate = new Date('2026-02-01T10:00:00Z')

    const first = await insertEvaluation({
      restaurantId: restaurant.id,
      createdAt: sameDate,
    })
    const second = await insertEvaluation({
      restaurantId: restaurant.id,
      createdAt: sameDate,
    })

    const [smallerId, biggerId] = [first.id, second.id].sort()
    const body = await getEvaluationsBody(cookie)

    expect(body.evaluations.map((item) => item.id)).toEqual([
      biggerId,
      smallerId,
    ])
  })

  it('filters list and totalCount by status while keeping global meta', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const customer = await createCustomer('Ana')

    await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      rate: 5,
      status: 'published',
      response: 'Obrigado!',
      respondedAt: new Date(),
    })
    await insertEvaluation({
      restaurantId: restaurant.id,
      rate: 4,
      status: 'published',
    })
    await insertEvaluation({
      restaurantId: restaurant.id,
      rate: 1,
      status: 'hidden',
    })

    const all = await getEvaluationsBody(cookie)
    expect(all.meta).toEqual({
      pageIndex: 0,
      perPage: 10,
      totalCount: 3,
      totalEvaluations: 3,
      averageRating: 4.5,
      respondedCount: 1,
    })

    const published = await getEvaluationsBody(cookie, '?status=published')
    expect(published.evaluations).toHaveLength(2)
    expect(
      published.evaluations.every((item) => item.status === 'published'),
    ).toBe(true)
    expect(published.meta).toEqual({
      pageIndex: 0,
      perPage: 10,
      totalCount: 2,
      totalEvaluations: 3,
      averageRating: 4.5,
      respondedCount: 1,
    })

    const hidden = await getEvaluationsBody(cookie, '?status=hidden')
    expect(hidden.evaluations).toHaveLength(1)
    expect(hidden.evaluations[0].status).toBe('hidden')
    expect(hidden.meta).toEqual({
      pageIndex: 0,
      perPage: 10,
      totalCount: 1,
      totalEvaluations: 3,
      averageRating: 4.5,
      respondedCount: 1,
    })
  })

  it('computes averageRating as an unrounded number of published evaluations', async () => {
    const { restaurant, cookie } = await setupRestaurant()

    for (const rate of [4, 4, 5]) {
      await insertEvaluation({ restaurantId: restaurant.id, rate })
    }

    const body = await getEvaluationsBody(cookie)

    expect(typeof body.meta.averageRating).toBe('number')
    expect(body.meta.averageRating).toBeCloseTo(13 / 3, 10)
    expect(body.meta.averageRating).not.toBe(4.3)
  })

  it('excludes hidden evaluations from averageRating', async () => {
    const { restaurant, cookie } = await setupRestaurant()

    await insertEvaluation({ restaurantId: restaurant.id, rate: 5 })
    await insertEvaluation({
      restaurantId: restaurant.id,
      rate: 1,
      status: 'hidden',
    })
    await insertEvaluation({
      restaurantId: restaurant.id,
      rate: 1,
      status: 'hidden',
    })

    const body = await getEvaluationsBody(cookie)

    expect(body.meta.averageRating).toBe(5)
  })

  it('returns averageRating 0 when there are no published evaluations', async () => {
    const { restaurant, cookie } = await setupRestaurant()

    await insertEvaluation({
      restaurantId: restaurant.id,
      rate: 1,
      status: 'hidden',
    })
    await insertEvaluation({
      restaurantId: restaurant.id,
      rate: 2,
      status: 'hidden',
    })

    const body = await getEvaluationsBody(cookie)

    expect(body.meta.averageRating).toBe(0)
  })

  it('returns an empty page and zeroed meta when the restaurant has no evaluations', async () => {
    const { cookie } = await setupRestaurant()

    const body = await getEvaluationsBody(cookie)

    expect(body.evaluations).toEqual([])
    expect(body.meta).toEqual({
      pageIndex: 0,
      perPage: 10,
      totalCount: 0,
      totalEvaluations: 0,
      averageRating: 0,
      respondedCount: 0,
    })
  })

  it('counts responded evaluations globally, regardless of status filter', async () => {
    const { restaurant, cookie } = await setupRestaurant()

    await insertEvaluation({
      restaurantId: restaurant.id,
      status: 'published',
      response: 'Resposta publicada',
      respondedAt: new Date(),
    })
    await insertEvaluation({ restaurantId: restaurant.id, status: 'published' })
    await insertEvaluation({
      restaurantId: restaurant.id,
      status: 'hidden',
      response: 'Resposta oculta',
      respondedAt: new Date(),
    })

    const all = await getEvaluationsBody(cookie)
    const published = await getEvaluationsBody(cookie, '?status=published')
    const hidden = await getEvaluationsBody(cookie, '?status=hidden')

    expect(all.meta.respondedCount).toBe(2)
    expect(published.meta.respondedCount).toBe(2)
    expect(hidden.meta.respondedCount).toBe(2)
    expect(published.meta.totalCount).toBe(2)
    expect(hidden.meta.totalCount).toBe(1)
  })

  it('keeps evaluations without a customer and returns customerName null', async () => {
    const { restaurant, cookie } = await setupRestaurant()

    const orphan = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: null,
      rate: 3,
    })

    const body = await getEvaluationsBody(cookie)

    expect(body.evaluations).toHaveLength(1)
    expect(body.evaluations[0]).toMatchObject({
      id: orphan.id,
      customerId: null,
      customerName: null,
    })
    expect(body.meta.totalEvaluations).toBe(1)
  })

  it('projects the evaluation dates instead of the customer dates', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const customer = await createCustomer('Ana')

    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      createdAt: new Date('2026-03-01T10:00:00Z'),
    })

    const body = await getEvaluationsBody(cookie)
    const [item] = body.evaluations

    expect(new Date(item.createdAt as string).getTime()).toBe(
      (evaluation.createdAt as Date).getTime(),
    )
    expect(new Date(item.updatedAt).getTime()).toBe(
      evaluation.updatedAt.getTime(),
    )
    expect(item.customerName).toBe('Ana')
  })

  it('returns only evaluations from the managed restaurant', async () => {
    const restaurantA = await setupRestaurant('Restaurant A')
    const restaurantB = await setupRestaurant('Restaurant B')

    const evaluationA = await insertEvaluation({
      restaurantId: restaurantA.restaurant.id,
      rate: 5,
    })
    await insertEvaluation({
      restaurantId: restaurantB.restaurant.id,
      rate: 4,
    })

    const body = await getEvaluationsBody(restaurantA.cookie)

    expect(body.evaluations.map((item) => item.id)).toEqual([evaluationA.id])
    expect(body.meta.totalEvaluations).toBe(1)
  })

  it('allows an admin scoped to a restaurant', async () => {
    const { restaurant } = await setupRestaurant()
    const admin = await createUser({
      name: 'Admin',
      email: nextEmail('admin'),
      role: 'admin',
      restaurantId: restaurant.id,
    })
    const cookie = await loginAs(app, admin.id)

    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
    })

    const body = await getEvaluationsBody(cookie)

    expect(body.evaluations.map((item) => item.id)).toEqual([evaluation.id])
  })

  it('returns 401 UNAUTHORIZED for anonymous requests', async () => {
    const response = await requestEvaluations(null)

    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })

  for (const role of ['customer', 'kitchen', 'delivery'] as const) {
    it(`returns 401 NOT_A_MANAGER for ${role}`, async () => {
      const user = await createUser({
        name: role,
        email: nextEmail(role),
        role,
      })
      const cookie = await loginAs(app, user.id)

      const response = await requestEvaluations(cookie)

      expect(response.status).toBe(401)
      expect(await response.json()).toMatchObject({ code: 'NOT_A_MANAGER' })
    })
  }

  it('returns 401 NOT_A_MANAGER for an admin without a restaurant', async () => {
    const admin = await createUser({
      name: 'Admin sem loja',
      email: nextEmail('admin'),
      role: 'admin',
    })
    const cookie = await loginAs(app, admin.id)

    const response = await requestEvaluations(cookie)

    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'NOT_A_MANAGER' })
  })
})

describe('POST /evaluations', () => {
  it('POST as customer creates evaluation', async () => {
    const managerA = await createUser({
      name: 'Manager A',
      email: 'managerA2@example.com',
      role: 'manager',
    })
    const customer = await createUser({
      name: 'Customer',
      email: 'customer2@example.com',
      role: 'customer',
    })
    const restaurant = await createRestaurant(managerA.id, 'Restaurant A')

    const cookie = await loginAs(app, customer.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          restaurantId: restaurant.id,
          rate: 5,
          comment: 'ok',
        }),
      }),
    )
    expect(res.status).toBe(201)

    const rows = await db.select().from(evaluations)
    expect(rows).toHaveLength(1)
    expect(rows[0].customerId).toBe(customer.id)
  })

  it('POST as manager returns 403', async () => {
    const manager = await createUser({
      name: 'Manager',
      email: 'manager3@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id, 'Restaurant')

    const cookie = await loginAs(app, manager.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          restaurantId: restaurant.id,
          rate: 5,
          comment: 'ok',
        }),
      }),
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'FORBIDDEN' })
  })

  it('POST with nonexistent restaurant returns 404', async () => {
    const customer = await createUser({
      name: 'Customer',
      email: 'customer3@example.com',
      role: 'customer',
    })
    const cookie = await loginAs(app, customer.id)

    const res = await app.handle(
      new Request('http://localhost/evaluations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          restaurantId: 'nao-existe',
          rate: 5,
          comment: 'ok',
        }),
      }),
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
  })
})
