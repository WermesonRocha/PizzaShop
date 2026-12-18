import { createId } from '@paralleldrive/cuid2'
import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { staffInvites, users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { buildAuthCookieOptions } from '../authentication'
import { env } from '@/env'

export const acceptStaffInvite = new Elysia().use(authentication).post(
  '/staff/accept',
  async ({ set, body, signUser }) => {
    const invite = await db.query.staffInvites.findFirst({
      where: (fields, { eq }) => eq(fields.token, body.token),
    })

    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Convite inválido ou expirado.' }
    }

    const existingUser = await db.query.users.findFirst({
      where: (fields, { eq }) => eq(fields.email, invite.email),
    })

    let userId: string
    if (existingUser) {
      userId = existingUser.id
      await db
        .update(users)
        .set({ role: invite.role, restaurantId: invite.restaurantId })
        .where(eq(users.id, existingUser.id))
    } else {
      const [user] = await db
        .insert(users)
        .values({
          email: invite.email,
          name: invite.email.split('@')[0],
          role: invite.role,
          restaurantId: invite.restaurantId,
        })
        .returning()
      userId = user.id
    }

    await db
      .update(staffInvites)
      .set({ acceptedAt: new Date() })
      .where(eq(staffInvites.id, invite.id))

    await signUser({ restaurantId: invite.restaurantId, role: invite.role, sub: userId })

    set.status = 204
  },
  {
    body: t.Object({
      token: t.String({ minLength: 1 }),
    }),
  },
)