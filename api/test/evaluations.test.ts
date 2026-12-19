import { beforeEach, describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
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

  async function setupPostContext() {
    const { restaurant } = await setupRestaurant()
    const customer = await createCustomer('Cliente')
    const cookie = await loginAs(app, customer.id)

    return { restaurant, customer, cookie }
  }

  function postEvaluation(
    cookie: string | null,
    body: Record<string, unknown>,
  ): Promise<Response> {
    return app.handle(
      new Request('http://localhost/evaluations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    )
  }

  it('trims the comment before saving', async () => {
    const { restaurant, customer, cookie } = await setupPostContext()

    const response = await postEvaluation(cookie, {
      restaurantId: restaurant.id,
      rate: 5,
      comment: '  ótimo  ',
    })

    expect(response.status).toBe(201)

    const rows = await db.select().from(evaluations)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      restaurantId: restaurant.id,
      customerId: customer.id,
      rate: 5,
      comment: 'ótimo',
    })
  })

  for (const comment of ['', '   ']) {
    it(`normalizes empty comment ${JSON.stringify(comment)} to null`, async () => {
      const { restaurant, cookie } = await setupPostContext()

      const response = await postEvaluation(cookie, {
        restaurantId: restaurant.id,
        rate: 4,
        comment,
      })

      expect(response.status).toBe(201)

      const [row] = await db.select().from(evaluations)
      expect(row).toMatchObject({ rate: 4, comment: null })
    })
  }

  it('accepts comments up to 1000 characters after trim', async () => {
    for (const comment of ['a'.repeat(1000), `  ${'a'.repeat(1000)}  `]) {
      await resetDatabase()
      const { restaurant, cookie } = await setupPostContext()

      const response = await postEvaluation(cookie, {
        restaurantId: restaurant.id,
        rate: 5,
        comment,
      })

      expect(response.status).toBe(201)

      const [row] = await db.select().from(evaluations)
      expect(row.comment).toBe('a'.repeat(1000))
    }
  })

  it('rejects comments longer than 1000 characters after trim with 400', async () => {
    for (const comment of ['a'.repeat(1001), `  ${'a'.repeat(1001)}  `]) {
      await resetDatabase()
      const { restaurant, cookie } = await setupPostContext()

      const response = await postEvaluation(cookie, {
        restaurantId: restaurant.id,
        rate: 5,
        comment,
      })

      expect(response.status).toBe(400)
      const body = (await response.json()) as { code: string; message: string }
      expect(body).toMatchObject({ code: 'BAD_REQUEST' })
      expect(typeof body.message).toBe('string')

      const rows = await db.select().from(evaluations)
      expect(rows).toHaveLength(0)
    }
  })

  it('returns 422 VALIDATION for non-string or null comment', async () => {
    const { restaurant, cookie } = await setupPostContext()

    for (const comment of [123, true, {}, null]) {
      const response = await postEvaluation(cookie, {
        restaurantId: restaurant.id,
        rate: 5,
        comment,
      })

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({ code: 'VALIDATION' })
    }

    const rows = await db.select().from(evaluations)
    expect(rows).toHaveLength(0)
  })
})

function patchEvaluation(
  cookie: string | null,
  id: string,
  body: unknown,
): Promise<Response> {
  return app.handle(
    new Request(`http://localhost/evaluations/${id}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  )
}

function patchEvaluationRaw(
  cookie: string | null,
  id: string,
  rawBody: string | undefined,
): Promise<Response> {
  const headers: Record<string, string> = cookie ? { cookie } : {}

  if (rawBody !== undefined) {
    headers['content-type'] = 'application/json'
  }

  return app.handle(
    new Request(`http://localhost/evaluations/${id}`, {
      method: 'PATCH',
      headers,
      body: rawBody,
    }),
  )
}

async function findEvaluation(id: string) {
  const [row] = await db
    .select()
    .from(evaluations)
    .where(eq(evaluations.id, id))

  return row
}

describe('PATCH /evaluations/:id', () => {
  it('answers an evaluation with trimmed response and returns the full projection', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const customer = await createCustomer('Ana')
    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: customer.id,
      rate: 4,
      comment: 'Boa pizza',
    })

    const response = await patchEvaluation(cookie, evaluation.id, {
      response: '  Obrigado pela avaliação!  ',
    })

    expect(response.status).toBe(200)

    const body = (await response.json()) as EvaluationItem

    expect(Object.keys(body).sort()).toEqual(EVALUATION_KEYS)
    expect(body).toMatchObject({
      id: evaluation.id,
      customerId: customer.id,
      restaurantId: restaurant.id,
      rate: 4,
      comment: 'Boa pizza',
      response: 'Obrigado pela avaliação!',
      status: 'published',
      featured: false,
      customerName: 'Ana',
    })
    expect(body.respondedAt).not.toBeNull()

    for (const sensitiveKey of ['email', 'phone', 'role']) {
      expect(body).not.toHaveProperty(sensitiveKey)
    }

    const row = await findEvaluation(evaluation.id)
    expect(row.response).toBe('Obrigado pela avaliação!')
    expect(row.respondedAt).not.toBeNull()
  })

  it('edits an existing response and refreshes respondedAt', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const oldDate = new Date('2020-01-01T10:00:00Z')
    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      response: 'Resposta antiga',
      respondedAt: oldDate,
      updatedAt: oldDate,
    })

    const response = await patchEvaluation(cookie, evaluation.id, {
      response: '  Resposta nova  ',
    })

    expect(response.status).toBe(200)

    const body = (await response.json()) as EvaluationItem

    expect(body.response).toBe('Resposta nova')
    expect(new Date(body.respondedAt as string).getTime()).toBeGreaterThan(
      oldDate.getTime(),
    )
    expect(new Date(body.updatedAt).getTime()).toBeGreaterThan(
      oldDate.getTime(),
    )
  })

  it('removes the response and clears respondedAt with response null', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      response: 'Resposta',
      respondedAt: new Date('2020-01-01T10:00:00Z'),
    })

    const response = await patchEvaluation(cookie, evaluation.id, {
      response: null,
    })

    expect(response.status).toBe(200)

    const body = (await response.json()) as EvaluationItem

    expect(body.response).toBeNull()
    expect(body.respondedAt).toBeNull()

    const row = await findEvaluation(evaluation.id)
    expect(row.response).toBeNull()
    expect(row.respondedAt).toBeNull()
  })

  it('validates response emptiness and length after trim', async () => {
    const { restaurant, cookie } = await setupRestaurant()

    for (const invalid of ['', '   ', 'a'.repeat(501), `  ${'a'.repeat(501)}`]) {
      const evaluation = await insertEvaluation({
        restaurantId: restaurant.id,
      })

      const response = await patchEvaluation(cookie, evaluation.id, {
        response: invalid,
      })

      expect(response.status).toBe(400)
      const body = (await response.json()) as { code: string; message: string }
      expect(body).toMatchObject({ code: 'BAD_REQUEST' })
      expect(typeof body.message).toBe('string')
    }

    for (const valid of ['a'.repeat(500), `  ${'a'.repeat(500)}  `]) {
      const evaluation = await insertEvaluation({
        restaurantId: restaurant.id,
      })

      const response = await patchEvaluation(cookie, evaluation.id, {
        response: valid,
      })

      expect(response.status).toBe(200)
      const body = (await response.json()) as EvaluationItem
      expect(body.response).toBe('a'.repeat(500))
    }
  })

  it('returns 422 for non-string response', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    for (const value of [123, true, {}]) {
      const response = await patchEvaluation(cookie, evaluation.id, {
        response: value,
      })

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({ code: 'VALIDATION' })
    }
  })

  it('rejects an empty body with 400 and unknown fields with 422', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    const emptyResponse = await patchEvaluation(cookie, evaluation.id, {})
    expect(emptyResponse.status).toBe(400)
    const emptyBody = (await emptyResponse.json()) as {
      code: string
      message: string
    }
    expect(emptyBody).toMatchObject({ code: 'BAD_REQUEST' })
    expect(typeof emptyBody.message).toBe('string')

    const unknownResponse = await patchEvaluation(cookie, evaluation.id, {
      foo: 'bar',
    })
    expect(unknownResponse.status).toBe(422)
    expect(await unknownResponse.json()).toEqual({ code: 'VALIDATION' })
  })

  it('returns 422 for missing, null or malformed JSON body', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    for (const rawBody of [undefined, 'null', '{']) {
      const response = await patchEvaluationRaw(
        cookie,
        evaluation.id,
        rawBody,
      )

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({ code: 'VALIDATION' })
    }
  })

  it('accepts featured false and response null as present fields', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    const featuredResponse = await patchEvaluation(cookie, evaluation.id, {
      featured: false,
    })
    expect(featuredResponse.status).toBe(200)
    expect(((await featuredResponse.json()) as EvaluationItem).featured).toBe(
      false,
    )

    const responseNull = await patchEvaluation(cookie, evaluation.id, {
      response: null,
    })
    expect(responseNull.status).toBe(200)
    expect(((await responseNull.json()) as EvaluationItem).response).toBeNull()
  })

  it('validates status and featured schema types', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    for (const body of [
      { status: 'archived' },
      { status: '' },
      { featured: 'true' },
      { featured: 1 },
    ]) {
      const response = await patchEvaluation(cookie, evaluation.id, body)

      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({ code: 'VALIDATION' })
    }
  })

  it('accepts ids with 1 and 64 characters and rejects 65 with 422', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const shortId = 'a'
    const longId = 'b'.repeat(64)
    await insertEvaluation({ id: shortId, restaurantId: restaurant.id })
    await insertEvaluation({ id: longId, restaurantId: restaurant.id })

    const shortResponse = await patchEvaluation(cookie, shortId, {
      response: 'ok',
    })
    expect(shortResponse.status).toBe(200)

    const longResponse = await patchEvaluation(cookie, longId, {
      response: 'ok',
    })
    expect(longResponse.status).toBe(200)

    const tooLongResponse = await patchEvaluation(cookie, 'c'.repeat(65), {
      response: 'ok',
    })
    expect(tooLongResponse.status).toBe(422)
    expect(await tooLongResponse.json()).toEqual({ code: 'VALIDATION' })
  })

  it('clears featured when hiding without explicit featured', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      status: 'published',
      featured: true,
    })

    const response = await patchEvaluation(cookie, evaluation.id, {
      status: 'hidden',
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      status: 'hidden',
      featured: false,
    })
  })

  it('rejects hiding a featured evaluation and featuring a hidden one', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const published = await insertEvaluation({
      restaurantId: restaurant.id,
      status: 'published',
      featured: false,
    })
    const hidden = await insertEvaluation({
      restaurantId: restaurant.id,
      status: 'hidden',
      featured: false,
    })

    const conflictResponse = await patchEvaluation(cookie, published.id, {
      status: 'hidden',
      featured: true,
    })
    expect(conflictResponse.status).toBe(400)
    expect(await conflictResponse.json()).toMatchObject({
      code: 'BAD_REQUEST',
    })

    const featureHiddenResponse = await patchEvaluation(cookie, hidden.id, {
      featured: true,
    })
    expect(featureHiddenResponse.status).toBe(400)
    expect(await featureHiddenResponse.json()).toMatchObject({
      code: 'BAD_REQUEST',
    })

    const publishedRow = await findEvaluation(published.id)
    expect(publishedRow.status).toBe('published')
    expect(publishedRow.featured).toBe(false)

    const hiddenRow = await findEvaluation(hidden.id)
    expect(hiddenRow.status).toBe('hidden')
    expect(hiddenRow.featured).toBe(false)
  })

  it('publishes and features a hidden evaluation, and features a published one', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const hidden = await insertEvaluation({
      restaurantId: restaurant.id,
      status: 'hidden',
      featured: false,
    })
    const published = await insertEvaluation({
      restaurantId: restaurant.id,
      status: 'published',
      featured: false,
    })

    const publishResponse = await patchEvaluation(cookie, hidden.id, {
      status: 'published',
      featured: true,
    })
    expect(publishResponse.status).toBe(200)
    expect(await publishResponse.json()).toMatchObject({
      status: 'published',
      featured: true,
    })

    const featureResponse = await patchEvaluation(cookie, published.id, {
      featured: true,
    })
    expect(featureResponse.status).toBe(200)
    expect(await featureResponse.json()).toMatchObject({
      status: 'published',
      featured: true,
    })
  })

  it('preserves respondedAt on moderation and featured changes and always updates updatedAt', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const oldRespondedAt = new Date('2020-01-01T10:00:00Z')
    const oldUpdatedAt = new Date('2020-01-02T10:00:00Z')
    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      response: 'Resposta',
      respondedAt: oldRespondedAt,
      updatedAt: oldUpdatedAt,
      status: 'published',
      featured: false,
    })

    const firstResponse = await patchEvaluation(cookie, evaluation.id, {
      featured: true,
    })
    expect(firstResponse.status).toBe(200)

    const firstBody = (await firstResponse.json()) as EvaluationItem
    expect(new Date(firstBody.respondedAt as string).getTime()).toBe(
      oldRespondedAt.getTime(),
    )
    expect(new Date(firstBody.updatedAt).getTime()).toBeGreaterThan(
      oldUpdatedAt.getTime(),
    )

    await db
      .update(evaluations)
      .set({ updatedAt: oldUpdatedAt })
      .where(eq(evaluations.id, evaluation.id))

    const idempotentResponse = await patchEvaluation(cookie, evaluation.id, {
      featured: true,
    })
    expect(idempotentResponse.status).toBe(200)

    const idempotentBody = (await idempotentResponse.json()) as EvaluationItem
    expect(new Date(idempotentBody.respondedAt as string).getTime()).toBe(
      oldRespondedAt.getTime(),
    )
    expect(new Date(idempotentBody.updatedAt).getTime()).toBeGreaterThan(
      oldUpdatedAt.getTime(),
    )
  })

  it('returns customerName null without omitting the key when there is no customer', async () => {
    const { restaurant, cookie } = await setupRestaurant()
    const evaluation = await insertEvaluation({
      restaurantId: restaurant.id,
      customerId: null,
    })

    const response = await patchEvaluation(cookie, evaluation.id, {
      response: 'Obrigado!',
    })

    expect(response.status).toBe(200)

    const body = (await response.json()) as EvaluationItem

    expect(Object.keys(body).sort()).toEqual(EVALUATION_KEYS)
    expect(body.customerName).toBeNull()
    expect(body).toHaveProperty('customerName')
  })

  it('returns 404 for a nonexistent evaluation', async () => {
    const { cookie } = await setupRestaurant()

    const response = await patchEvaluation(cookie, 'nao-existe', {
      response: 'ok',
    })

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns 404 for another restaurant evaluation without changing the database', async () => {
    const restaurantA = await setupRestaurant('Restaurant A')
    const restaurantB = await setupRestaurant('Restaurant B')
    const evaluationB = await insertEvaluation({
      restaurantId: restaurantB.restaurant.id,
      response: 'Original',
      respondedAt: new Date('2020-01-01T10:00:00Z'),
      status: 'published',
      featured: false,
    })

    const response = await patchEvaluation(restaurantA.cookie, evaluationB.id, {
      response: 'Alterada',
      status: 'hidden',
      featured: false,
    })

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ code: 'NOT_FOUND' })

    const row = await findEvaluation(evaluationB.id)
    expect(row.response).toBe('Original')
    expect(row.status).toBe('published')
    expect(row.featured).toBe(false)
    expect((row.respondedAt as Date).getTime()).toBe(
      new Date('2020-01-01T10:00:00Z').getTime(),
    )
  })

  it('allows an admin scoped to the restaurant', async () => {
    const { restaurant } = await setupRestaurant()
    const admin = await createUser({
      name: 'Admin',
      email: nextEmail('admin'),
      role: 'admin',
      restaurantId: restaurant.id,
    })
    const cookie = await loginAs(app, admin.id)
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    const response = await patchEvaluation(cookie, evaluation.id, {
      featured: true,
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ featured: true })
  })

  it('returns 401 UNAUTHORIZED for anonymous requests', async () => {
    const { restaurant } = await setupRestaurant()
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    const response = await patchEvaluation(null, evaluation.id, {
      response: 'ok',
    })

    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'UNAUTHORIZED' })

    const row = await findEvaluation(evaluation.id)
    expect(row.response).toBeNull()
  })

  for (const role of ['customer', 'kitchen', 'delivery'] as const) {
    it(`returns 401 NOT_A_MANAGER for ${role}`, async () => {
      const { restaurant } = await setupRestaurant()
      const user = await createUser({
        name: role,
        email: nextEmail(role),
        role,
      })
      const cookie = await loginAs(app, user.id)
      const evaluation = await insertEvaluation({
        restaurantId: restaurant.id,
      })

      const response = await patchEvaluation(cookie, evaluation.id, {
        response: 'ok',
      })

      expect(response.status).toBe(401)
      expect(await response.json()).toMatchObject({ code: 'NOT_A_MANAGER' })
    })
  }

  it('returns 401 NOT_A_MANAGER for an admin without a restaurant', async () => {
    const { restaurant } = await setupRestaurant()
    const admin = await createUser({
      name: 'Admin sem loja',
      email: nextEmail('admin'),
      role: 'admin',
    })
    const cookie = await loginAs(app, admin.id)
    const evaluation = await insertEvaluation({ restaurantId: restaurant.id })

    const response = await patchEvaluation(cookie, evaluation.id, {
      response: 'ok',
    })

    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'NOT_A_MANAGER' })
  })
})
