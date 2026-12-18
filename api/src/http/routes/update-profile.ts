import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { restaurants } from '@/db/schema'
import { eq } from 'drizzle-orm'

export const updateProfile = new Elysia().use(authentication).put(
  '/profile',
  async ({ getManagedRestaurantId, set, body }) => {
    const restaurantId = await getManagedRestaurantId()
    const { name, description, autoPrintOnApprove } = body

    await db
      .update(restaurants)
      .set({
        name,
        description,
        ...(autoPrintOnApprove !== undefined && { autoPrintOnApprove }),
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, restaurantId))

    set.status = 204
  },
  {
    body: t.Object({
      name: t.String(),
      description: t.Optional(t.String()),
      autoPrintOnApprove: t.Optional(t.Boolean()),
    }),
  },
)
