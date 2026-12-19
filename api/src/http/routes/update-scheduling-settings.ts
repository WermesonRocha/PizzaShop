import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { restaurants } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { requireRole } from '../authorization'
import { BadRequestError } from './errors/bad-request-error'

export const updateSchedulingSettings = new Elysia()
  .use(authentication)
  .onError(({ code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .patch(
    '/managed-restaurant/scheduling',
    async ({ getCurrentUser, getManagedRestaurantId, body, set }) => {
      const { role } = await getCurrentUser()
      requireRole(role, 'admin', 'manager')

      const restaurantId = await getManagedRestaurantId()
      const { enabled, capacityPerWindow } = body

      if (enabled === undefined && capacityPerWindow === undefined) {
        throw new BadRequestError(
          'At least one scheduling setting must be provided.',
          'BAD_REQUEST',
        )
      }

      await db
        .update(restaurants)
        .set({
          ...(enabled !== undefined && { schedulingEnabled: enabled }),
          ...(capacityPerWindow !== undefined && {
            schedulingCapacityPerWindow: capacityPerWindow,
          }),
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, restaurantId))

      set.status = 204
    },
    {
      body: t.Object({
        enabled: t.Optional(t.Boolean()),
        capacityPerWindow: t.Optional(
          t.Integer({ minimum: 1, maximum: 100 }),
        ),
      }),
    },
  )
