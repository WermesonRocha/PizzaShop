import Elysia, { t } from 'elysia'
import dayjs from 'dayjs'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { authLinks } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { UnauthorizedError } from './errors/unauthorized-error'
import { env } from '@/env'

export const authenticateFromLink = new Elysia().use(authentication).get(
  '/auth-links/authenticate',
  async ({ signUser, query, set }) => {
    const { code } = query

    const authLinkFromCode = await db.query.authLinks.findFirst({
      where(fields, { eq }) {
        return eq(fields.code, code)
      },
    })

    if (!authLinkFromCode) {
      throw new UnauthorizedError()
    }

    if (dayjs().diff(authLinkFromCode.createdAt, 'minutes') > 15) {
      throw new UnauthorizedError()
    }

    const user = await db.query.users.findFirst({
      where(fields, { eq }) {
        return eq(fields.id, authLinkFromCode.userId)
      },
    })

    const managedRestaurant = await db.query.restaurants.findFirst({
      where(fields, { eq }) {
        return eq(fields.managerId, authLinkFromCode.userId)
      },
    })

    await signUser({
      restaurantId: managedRestaurant?.id ?? user?.restaurantId ?? undefined,
      role: user?.role ?? 'customer',
      sub: authLinkFromCode.userId,
    })

    await db.delete(authLinks).where(eq(authLinks.code, code))

    set.redirect = env.AUTH_REDIRECT_URL
  },
  {
    query: t.Object({
      code: t.String(),
      redirect: t.Optional(t.String()),
    }),
  },
)
