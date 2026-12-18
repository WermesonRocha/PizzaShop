import { createId } from '@paralleldrive/cuid2'
import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { staffInvites, users } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { createRateLimiter } from '../rate-limit'
import { requireRole } from '../authorization'
import { resend } from '@/mail/client'

const limiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 })

export const inviteStaff = new Elysia().use(authentication).post(
  '/staff/invites',
  async ({ getManagedRestaurantId, getCurrentUser, set, body }) => {
    const restaurantId = await getManagedRestaurantId()
    const { role } = await getCurrentUser()
    requireRole(role, 'admin', 'manager')

    const normalizedEmail = body.email.trim().toLowerCase()
    const key = `invite:${restaurantId}:${normalizedEmail}`
    const rate = limiter.check(key)
    if (!rate.allowed) {
      set.status = 429
      return { code: 'TOO_MANY_REQUESTS', message: 'Muitas solicitações.' }
    }

    const existingUser = await db.query.users.findFirst({
      where: (fields, { eq }) => eq(fields.email, normalizedEmail),
    })
    if (existingUser) {
      set.status = 409
      return { code: 'EMAIL_ALREADY_EXISTS', message: 'Usuário já existe.' }
    }

    const token = createId()
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

    await db.insert(staffInvites).values({
      email: normalizedEmail,
      expiresAt,
      invitedBy: (await getCurrentUser()).sub,
      restaurantId,
      role: body.role,
      token,
    })

    const inviteLink = `${process.env.AUTH_REDIRECT_URL ?? 'http://localhost:5173'}/accept-invite?token=${token}`

    try {
      await resend.emails.send({
        from: 'Pizza Shop <naoresponda@fala.dev>',
        to: normalizedEmail,
        subject: '[Pizza Shop] Convite para equipe',
        html: `<p>Você foi convidado para a equipe. <a href="${inviteLink}">Aceitar convite</a></p>`,
      })
    } catch {
      // ignore
    }

    set.status = 201
    return { ok: true }
  },
  {
    body: t.Object({
      email: t.String({ format: 'email' }),
      role: t.Union([t.Literal('manager'), t.Literal('kitchen'), t.Literal('delivery')]),
    }),
  },
)