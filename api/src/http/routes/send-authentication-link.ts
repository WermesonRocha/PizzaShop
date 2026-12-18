import Elysia, { t } from 'elysia'
import { db } from '@/db/connection'
import { authLinks } from '@/db/schema'
import { createId } from '@paralleldrive/cuid2'
import { env } from '@/env'
import { eq } from 'drizzle-orm'
import { createRateLimiter } from '../rate-limit'
import { sendAuthenticationEmail } from '@/mail/send-authentication-link'

const limiter = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 })

export const sendAuthenticationLink = new Elysia().post(
  '/authenticate',
  async ({ body, set }) => {
    const { email } = body
    const normalizedEmail = email.trim().toLowerCase()

    const rateLimit = limiter.check(normalizedEmail)
    if (!rateLimit.allowed) {
      set.status = 429
      return {
        code: 'TOO_MANY_REQUESTS',
        message: 'Muitas solicitações. Tente novamente em instantes.',
      }
    }

    const userFromEmail = await db.query.users.findFirst({
      where(fields, { eq }) {
        return eq(fields.email, normalizedEmail)
      },
    })

    if (!userFromEmail) {
      return { ok: true }
    }

    await db.delete(authLinks).where(eq(authLinks.userId, userFromEmail.id))

    const authLinkCode = createId()

    await db.insert(authLinks).values({
      userId: userFromEmail.id,
      code: authLinkCode,
    })

    const authLink = new URL('/auth-links/authenticate', env.API_BASE_URL)
    authLink.searchParams.set('code', authLinkCode)
    authLink.searchParams.set('redirect', env.AUTH_REDIRECT_URL)

    // TODO: remove this debug log before production
    if (process.env.DEBUG_AUTH_LINK === 'true') {
      console.log(authLink.toString())
    }

    try {
      await sendAuthenticationEmail({
        to: normalizedEmail,
        authLink: authLink.toString(),
      })
    } catch {
      await db.delete(authLinks).where(eq(authLinks.code, authLinkCode))
      console.error('Falha ao enviar e-mail de autenticação.')
    }

    return { ok: true }
  },
  {
    body: t.Object({
      email: t.String({ format: 'email' }),
    }),
  },
)
