import { and, eq } from 'drizzle-orm'
import Elysia, { t } from 'elysia'
import { db } from '@/db/connection'
import { evaluations, users } from '@/db/schema'
import { authentication } from '../authentication'
import { BadRequestError } from './errors/bad-request-error'
import { NotFoundError } from './errors/not-found-error'

const MAX_RESPONSE_LENGTH = 500

export const updateEvaluation = new Elysia()
  .use(authentication)
  .onError(({ code, error, set, request }) => {
    if (code !== 'UNKNOWN' || !(error instanceof SyntaxError)) {
      return
    }

    const pathname = new URL(request.url).pathname

    if (request.method === 'PATCH' && /^\/evaluations\/[^/]+$/.test(pathname)) {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .patch(
    '/evaluations/:id',
    async ({ params, body, getManagedRestaurantId }) => {
      const restaurantId = await getManagedRestaurantId()
      const { id } = params

      const hasKnownField =
        body.response !== undefined ||
        body.status !== undefined ||
        body.featured !== undefined

      if (!hasKnownField) {
        throw new BadRequestError('Nenhum campo para atualizar.')
      }

      return db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(evaluations)
          .where(
            and(
              eq(evaluations.id, id),
              eq(evaluations.restaurantId, restaurantId),
            ),
          )
          .for('update')

        if (!current) {
          throw new NotFoundError('Evaluation not found.')
        }

        const updates: Partial<typeof evaluations.$inferInsert> = {}

        if (body.response !== undefined) {
          if (body.response === null) {
            updates.response = null
            updates.respondedAt = null
          } else {
            const trimmed = body.response.trim()

            if (trimmed.length === 0) {
              throw new BadRequestError('Resposta não pode ser vazia.')
            }

            if (trimmed.length > MAX_RESPONSE_LENGTH) {
              throw new BadRequestError(
                'Resposta deve ter no máximo 500 caracteres.',
              )
            }

            updates.response = trimmed
            updates.respondedAt = new Date()
          }
        }

        const nextStatus = body.status ?? current.status
        let nextFeatured = body.featured ?? current.featured

        if (body.featured === true && nextStatus === 'hidden') {
          throw new BadRequestError(
            'Não é possível destacar uma avaliação oculta.',
          )
        }

        if (nextStatus === 'hidden') {
          nextFeatured = false
        }

        if (body.status !== undefined || body.featured !== undefined) {
          updates.status = nextStatus
          updates.featured = nextFeatured
        }

        updates.updatedAt = new Date()

        const [updated] = await tx
          .update(evaluations)
          .set(updates)
          .where(
            and(
              eq(evaluations.id, id),
              eq(evaluations.restaurantId, restaurantId),
            ),
          )
          .returning()

        if (!updated) {
          throw new NotFoundError('Evaluation not found.')
        }

        let customerName: string | null = null

        if (updated.customerId) {
          const [customer] = await tx
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, updated.customerId))

          customerName = customer?.name ?? null
        }

        return {
          id: updated.id,
          customerId: updated.customerId,
          restaurantId: updated.restaurantId,
          rate: updated.rate,
          comment: updated.comment,
          response: updated.response,
          respondedAt: updated.respondedAt,
          status: updated.status,
          featured: updated.featured,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          customerName,
        }
      })
    },
    {
      params: t.Object({ id: t.String({ minLength: 1, maxLength: 64 }) }),
      body: t.Object({
        response: t.Optional(t.Union([t.String(), t.Null()])),
        status: t.Optional(
          t.Union([t.Literal('published'), t.Literal('hidden')]),
        ),
        featured: t.Optional(t.Boolean()),
      }),
    },
  )
