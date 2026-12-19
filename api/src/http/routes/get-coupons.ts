import Elysia from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { coupons } from '@/db/schema'
import { desc, eq } from 'drizzle-orm'

export const getCoupons = new Elysia().use(authentication).get(
  '/coupons',
  async ({ getManagedRestaurantId }) => {
    const restaurantId = await getManagedRestaurantId()
    const list = await db.query.coupons.findMany({
      where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
      orderBy: (fields, { desc }) => desc(fields.createdAt),
    })
    return { coupons: list }
  },
)