import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { and, count, desc, eq, gte, lte } from 'drizzle-orm'
import { db } from '@/db/connection'
import { orderItems, orders, products } from '@/db/schema'

export const getPopularProducts = new Elysia()
  .use(authentication)
  .get(
    '/metrics/popular-products',
    async ({ getManagedRestaurantId, query }) => {
      const restaurantId = await getManagedRestaurantId()
      const from = query.from ? new Date(query.from) : undefined
      const to = query.to ? new Date(query.to) : undefined

      const popularProducts = await db
        .select({
          product: products.name,
          amount: count(orderItems.id),
        })
        .from(orderItems)
        .leftJoin(orders, eq(orders.id, orderItems.orderId))
        .leftJoin(products, eq(products.id, orderItems.productId))
        .where(
          and(
            eq(orders.restaurantId, restaurantId),
            from ? gte(orders.createdAt, from) : undefined,
            to ? lte(orders.createdAt, to) : undefined,
          ),
        )
        .groupBy(products.name)
        .orderBy(desc(count(orderItems.id)))
        .limit(5)

      return popularProducts
    },
    {
      query: t.Object({
        from: t.Optional(t.String({ format: 'date-time' })),
        to: t.Optional(t.String({ format: 'date-time' })),
      }),
    },
  )