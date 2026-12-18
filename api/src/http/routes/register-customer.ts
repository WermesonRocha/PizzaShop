import { users } from '@/db/schema'
import { db } from '@/db/connection'
import Elysia from 'elysia'
import { z } from 'zod'

const registerCustomerBodySchema = z.object({
  name: z.string().min(1),
  phone: z.string(),
  email: z.string().email(),
})

export const registerCustomer = new Elysia().post(
  '/customers',
  async ({ body, set }) => {
    const parsed = registerCustomerBodySchema.safeParse(body)

    if (!parsed.success) {
      set.status = 400
      return { code: 'VALIDATION_ERROR', issues: parsed.error.issues }
    }

    const { name, phone, email } = parsed.data

    const existing = await db.query.users.findFirst({
      where: (fields, { eq }) => eq(fields.email, email),
    })

    if (existing) {
      set.status = 409
      return { code: 'EMAIL_ALREADY_EXISTS' }
    }

    try {
      const [user] = await db
        .insert(users)
        .values({
          name,
          email,
          phone,
          role: 'customer',
        })
        .returning()

      set.status = 201
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      }
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        set.status = 409
        return { code: 'EMAIL_ALREADY_EXISTS' }
      }
      throw error
    }
  },
)
