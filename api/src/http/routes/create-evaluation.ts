import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { evaluations } from '@/db/schema'
import { BadRequestError } from './errors/bad-request-error'
import { ForbiddenError } from './errors/forbidden-error'
import { NotFoundError } from './errors/not-found-error'

export const createEvaluation = new Elysia().use(authentication).post(
  '/evaluations',
  async ({ body, getCurrentUser, set }) => {
    const { sub: userId } = await getCurrentUser()
    const { restaurantId, rate, comment } = body

    const user = await db.query.users.findFirst({
      where: (fields, { eq }) => eq(fields.id, userId),
    })

    if (!user || user.role !== 'customer') {
      throw new ForbiddenError()
    }

    const restaurant = await db.query.restaurants.findFirst({
      where: (fields, { eq }) => eq(fields.id, restaurantId),
    })

    if (!restaurant) {
      throw new NotFoundError('Restaurant not found.')
    }

    const normalizedComment =
      comment === undefined ? undefined : comment.trim() || null
    if (normalizedComment && normalizedComment.length > 1000) {
      throw new BadRequestError('Comentário muito longo.')
    }

    set.status = 201

    await db.insert(evaluations).values({
      restaurantId,
      customerId: userId,
      rate,
      comment: normalizedComment ?? null,
    })
  },
  {
    body: t.Object({
      restaurantId: t.String(),
      rate: t.Integer({ minimum: 1, maximum: 5 }),
      comment: t.Optional(t.String()),
    }),
  },
)
