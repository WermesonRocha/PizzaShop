import { db } from '@/db/connection'
import Elysia, { t } from 'elysia'
import { z } from 'zod'
import { authentication } from '../authentication'

export const getEvaluations = new Elysia().use(authentication).get(
  '/evaluations',
  async ({ query, getManagedRestaurantId }) => {
    const restaurantId = await getManagedRestaurantId()

    const { pageIndex } = z
      .object({
        pageIndex: z.coerce.number().default(0),
      })
      .parse(query)

    const evaluations = await db.query.evaluations.findMany({
      where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
      offset: pageIndex * 10,
      limit: 10,
      orderBy: (evaluations, { desc }) => desc(evaluations.createdAt),
    })

    return evaluations
  },
  {
    query: t.Object({
      pageIndex: t.Numeric({ minimum: 0 }),
    }),
  },
)
