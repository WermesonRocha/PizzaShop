import Elysia, { t } from 'elysia'
import { orders, users } from '@/db/schema'
import { db } from '@/db/connection'
import { and, count, desc, eq, gte, ilike, lte, sql } from 'drizzle-orm'
import { createSelectSchema } from 'drizzle-typebox'
import { authentication } from '../authentication'

export const getOrders = new Elysia().use(authentication).get(
  '/orders',
  async ({ query, getCurrentUser, set, getRestaurantId }) => {
    const { customerName, from, orderId, pageIndex, perPage: queryPerPage, status, to } = query
    const perPage = queryPerPage ?? 10
    const restaurantId = await getRestaurantId()

    if (!restaurantId) {
      set.status = 401

      throw new Error('User is not a restaurant staff member.')
    }

    const baseQuery = db
      .select({
        orderId: orders.id,
        createdAt: orders.createdAt,
        status: orders.status,
        customerName: users.name,
        total: orders.totalInCents,
      })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.customerId))
      .where(
        and(
          eq(orders.restaurantId, restaurantId),
          orderId ? ilike(orders.id, `%${orderId}%`) : undefined,
          status ? eq(orders.status, status) : undefined,
          customerName ? ilike(users.name, `%${customerName}%`) : undefined,
          from ? gte(orders.createdAt, new Date(from)) : undefined,
          to ? lte(orders.createdAt, new Date(to)) : undefined,
        ),
      )

    const [ordersCount] = await db
      .select({ count: count() })
      .from(baseQuery.as('baseQuery'))

    const allOrders = await baseQuery
      .offset(pageIndex * perPage)
      .limit(perPage)
      .orderBy((fields) => {
        return [
          sql`CASE ${fields.status} 
            WHEN 'pending' THEN 1
            WHEN 'processing' THEN 2
            WHEN 'delivering' THEN 3
            WHEN 'delivered' THEN 4
            WHEN 'canceled' THEN 99
          END`,
          desc(fields.createdAt),
        ]
      })

    const result = {
      orders: allOrders,
      meta: {
        pageIndex,
        perPage,
        totalCount: ordersCount.count,
      },
    }

    return result
  },
  {
    query: t.Object({
      customerName: t.Optional(t.String()),
      from: t.Optional(t.String({ format: 'date-time' })),
      orderId: t.Optional(t.String()),
      pageIndex: t.Numeric({ minimum: 0 }),
      perPage: t.Optional(t.Numeric({ enum: [10, 20, 50] })),
      status: t.Optional(createSelectSchema(orders).properties.status),
      to: t.Optional(t.String({ format: 'date-time' })),
    }),
  },
)
