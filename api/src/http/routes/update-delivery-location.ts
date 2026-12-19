import { and, eq } from 'drizzle-orm'
import Elysia, { t } from 'elysia'
import { db } from '@/db/connection'
import { deliveryLocations, orders, restaurants } from '@/db/schema'
import { authentication } from '../authentication'
import { requireRole } from '../authorization'
import { broadcast } from '../events'
import { createRateLimiter } from '../rate-limit'
import { BadRequestError } from './errors/bad-request-error'
import { ForbiddenError } from './errors/forbidden-error'
import { NotFoundError } from './errors/not-found-error'

export const deliveryLocationRateLimiter = createRateLimiter({
  limit: 1,
  windowMs: 5 * 1000,
})

export const updateDeliveryLocation = new Elysia()
  .use(authentication)
  .onError(({ code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .post(
    '/orders/:id/location',
    async ({ params, body, getCurrentUser, getRestaurantId, set }) => {
      const { id: orderId } = params
      const { sub: userId, role } = await getCurrentUser()
      requireRole(role, 'delivery', 'admin', 'manager')

      const restaurantId = await getRestaurantId()
      const { latitude, longitude, accuracy } = body

      const result = await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(
            and(eq(orders.id, orderId), eq(orders.restaurantId, restaurantId)),
          )
          .for('update')

        if (!order) {
          throw new NotFoundError('Order not found.')
        }

        const [restaurant] = await tx
          .select({ trackingEnabled: restaurants.trackingEnabled })
          .from(restaurants)
          .where(eq(restaurants.id, restaurantId))

        if (!restaurant?.trackingEnabled) {
          return { kind: 'tracking_disabled' as const }
        }

        if (order.status !== 'delivering') {
          throw new BadRequestError(
            'O pedido não está em entrega.',
            'ORDER_NOT_DELIVERING',
          )
        }

        if (
          order.assignedDeliveryPersonId &&
          order.assignedDeliveryPersonId !== userId
        ) {
          throw new ForbiddenError()
        }

        const rateLimit = deliveryLocationRateLimiter.check(
          `${userId}:${orderId}`,
        )

        if (!rateLimit.allowed) {
          return {
            kind: 'rate_limited' as const,
            retryAfterSeconds: rateLimit.retryAfterSeconds,
          }
        }

        const [point] = await tx
          .insert(deliveryLocations)
          .values({
            orderId,
            latitude,
            longitude,
            accuracy,
          })
          .returning({ recordedAt: deliveryLocations.recordedAt })

        return { kind: 'ok' as const, recordedAt: point.recordedAt }
      })

      if (result.kind === 'tracking_disabled') {
        set.status = 403
        return {
          code: 'TRACKING_DISABLED',
          message: 'Rastreamento desativado para este restaurante.',
        }
      }

      if (result.kind === 'rate_limited') {
        set.status = 429
        return {
          code: 'TOO_MANY_REQUESTS',
          message: 'Muitas solicitações. Tente novamente em instantes.',
        }
      }

      set.status = 204

      broadcast(restaurantId, 'order.location', {
        orderId,
        latitude,
        longitude,
        accuracy: accuracy ?? null,
        recordedAt: result.recordedAt,
      })
    },
    {
      params: t.Object({
        id: t.String(),
      }),
      body: t.Object({
        latitude: t.Number({ minimum: -90, maximum: 90 }),
        longitude: t.Number({ minimum: -180, maximum: 180 }),
        accuracy: t.Optional(t.Number({ minimum: 0 })),
      }),
    },
  )
