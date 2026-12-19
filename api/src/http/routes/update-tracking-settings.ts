import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { restaurants } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { requireRole } from '../authorization'

export const updateTrackingSettings = new Elysia()
  .use(authentication)
  .onError(({ code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .patch(
    '/managed-restaurant/tracking',
    async ({ getCurrentUser, getManagedRestaurantId, body, set }) => {
      const { role } = await getCurrentUser()
      requireRole(role, 'admin', 'manager')

      const restaurantId = await getManagedRestaurantId()
      const { enabled } = body

      await db
        .update(restaurants)
        .set({
          trackingEnabled: enabled,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, restaurantId))

      set.status = 204
    },
    {
      body: t.Object({
        enabled: t.Boolean(),
      }),
    },
  )
