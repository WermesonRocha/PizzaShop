import { eq } from 'drizzle-orm'
import { restaurants, users } from '@/db/schema'
import { db } from '@/db/connection'
import Elysia, { t } from 'elysia'

export const registerRestaurant = new Elysia()
  .onError(({ code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .post(
    '/restaurants',
    async ({ body, set }) => {
      const { restaurantName, managerName, email, phone } = body

      const [existingUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))

      if (existingUser) {
        set.status = 409
        return { code: 'EMAIL_ALREADY_EXISTS' }
      }

      try {
        await db.transaction(async (tx) => {
          const [manager] = await tx
            .insert(users)
            .values({
              name: managerName,
              email,
              phone,
              role: 'manager',
            })
            .returning()

          const [restaurant] = await tx
            .insert(restaurants)
            .values({
              name: restaurantName,
              managerId: manager.id,
            })
            .returning()

          await tx
            .update(users)
            .set({ restaurantId: restaurant.id })
            .where(eq(users.id, manager.id))
        })
      } catch (error) {
        if ((error as { code?: string }).code === '23505') {
          set.status = 409
          return { code: 'EMAIL_ALREADY_EXISTS' }
        }

        throw error
      }

      set.status = 204
    },
    {
      body: t.Object({
        restaurantName: t.String(),
        managerName: t.String(),
        phone: t.String(),
        email: t.String({ format: 'email' }),
      }),
    },
  )
