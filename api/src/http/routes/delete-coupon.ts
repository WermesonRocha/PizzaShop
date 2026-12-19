import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { coupons } from '@/db/schema'
import { and, eq } from 'drizzle-orm'

export const deleteCoupon = new Elysia().use(authentication).delete(
  '/coupons/:id',
  async ({ getManagedRestaurantId, set, params }) => {
    const restaurantId = await getManagedRestaurantId()
    const { id } = params

    const existing = await db.query.coupons.findFirst({
      where: (fields, { eq, and }) =>
        and(eq(fields.id, id), eq(fields.restaurantId, restaurantId)),
    })

    if (!existing) {
      set.status = 404
      return { code: 'NOT_FOUND', message: 'Cupom não encontrado.' }
    }

    await db
      .delete(coupons)
      .where(and(eq(coupons.id, id), eq(coupons.restaurantId, restaurantId)))

    set.status = 204
  },
  {
    params: t.Object({
      id: t.String(),
    }),
  },
)