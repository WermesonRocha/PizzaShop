import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { orders } from '@/db/schema'
import { and, eq, gte, lte, sql } from 'drizzle-orm'

export const getReportsSummary = new Elysia().use(authentication).get(
  '/reports/summary',
  async ({ getManagedRestaurantId, query, set }) => {
    const restaurantId = await getManagedRestaurantId()
    const from = new Date(query.from)
    const to = new Date(query.to)

    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Período inválido.' }
    }

    const diffDays = (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)
    if (diffDays > 31) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Período máximo de 31 dias.' }
    }

    const [row] = await db
      .select({
        canceledOrders: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'canceled')`,
        orders: sql<number>`COUNT(*)`,
        receipt: sql<number>`COALESCE(SUM(${orders.totalInCents}) FILTER (WHERE ${orders.status} <> 'canceled'), 0)`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.restaurantId, restaurantId),
          gte(orders.createdAt, from),
          lte(orders.createdAt, to),
        ),
      )

    const ordersCount = Number(row?.orders ?? 0)
    const receipt = Number(row?.receipt ?? 0)
    const canceledOrders = Number(row?.canceledOrders ?? 0)
    const averageTicket = ordersCount > 0 ? Math.round(receipt / ordersCount) : 0

    return {
      averageTicket,
      canceledOrders,
      orders: ordersCount,
      receipt,
    }
  },
  {
    query: t.Object({
      from: t.String({ format: 'date-time' }),
      to: t.String({ format: 'date-time' }),
    }),
  },
)