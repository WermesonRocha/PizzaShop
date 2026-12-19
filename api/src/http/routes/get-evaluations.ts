import { and, count, desc, eq, isNotNull, sql } from 'drizzle-orm'
import Elysia, { t } from 'elysia'
import { db } from '@/db/connection'
import { evaluations, users } from '@/db/schema'
import { authentication } from '../authentication'
import { BadRequestError } from './errors/bad-request-error'

const PER_PAGE = 10
const MAX_PAGE_INDEX = 10000

export const getEvaluations = new Elysia().use(authentication).get(
  '/evaluations',
  async ({ query, getManagedRestaurantId }) => {
    const restaurantId = await getManagedRestaurantId()

    const pageIndex = query.pageIndex ?? 0

    if (
      !Number.isInteger(pageIndex) ||
      pageIndex < 0 ||
      pageIndex > MAX_PAGE_INDEX
    ) {
      throw new BadRequestError('pageIndex inválido.')
    }

    const restaurantFilter = eq(evaluations.restaurantId, restaurantId)
    const statusFilter = query.status
      ? eq(evaluations.status, query.status)
      : undefined

    const [
      [filteredCount],
      [totalCount],
      [respondedCount],
      [averageRatingRow],
      evaluationsPage,
    ] = await Promise.all([
      db
        .select({ value: count() })
        .from(evaluations)
        .where(and(restaurantFilter, statusFilter)),
      db.select({ value: count() }).from(evaluations).where(restaurantFilter),
      db
        .select({ value: count() })
        .from(evaluations)
        .where(and(restaurantFilter, isNotNull(evaluations.response))),
      db
        .select({ value: sql<string | null>`avg(${evaluations.rate})` })
        .from(evaluations)
        .where(and(restaurantFilter, eq(evaluations.status, 'published'))),
      db
        .select({
          id: evaluations.id,
          customerId: evaluations.customerId,
          restaurantId: evaluations.restaurantId,
          rate: evaluations.rate,
          comment: evaluations.comment,
          response: evaluations.response,
          respondedAt: evaluations.respondedAt,
          status: evaluations.status,
          featured: evaluations.featured,
          createdAt: evaluations.createdAt,
          updatedAt: evaluations.updatedAt,
          customerName: users.name,
        })
        .from(evaluations)
        .leftJoin(users, eq(users.id, evaluations.customerId))
        .where(and(restaurantFilter, statusFilter))
        .orderBy(
          sql`${evaluations.featured} DESC`,
          sql`${evaluations.createdAt} DESC NULLS LAST`,
          desc(evaluations.id),
        )
        .offset(pageIndex * PER_PAGE)
        .limit(PER_PAGE),
    ])

    return {
      evaluations: evaluationsPage,
      meta: {
        pageIndex,
        perPage: PER_PAGE,
        totalCount: filteredCount.value,
        totalEvaluations: totalCount.value,
        averageRating: Number(averageRatingRow?.value ?? 0),
        respondedCount: respondedCount.value,
      },
    }
  },
  {
    query: t.Object({
      pageIndex: t.Optional(t.Numeric()),
      status: t.Optional(
        t.Union([t.Literal('published'), t.Literal('hidden')]),
      ),
    }),
  },
)
