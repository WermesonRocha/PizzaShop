import Elysia, { Static, t } from 'elysia'
import cookie from '@elysiajs/cookie'
import jwt from '@elysiajs/jwt'
import { env } from '@/env'
import { UnauthorizedError } from './routes/errors/unauthorized-error'
import { NotAManagerError } from './routes/errors/not-a-manager-error'
import { ForbiddenError } from './routes/errors/forbidden-error'
import { NotFoundError } from './routes/errors/not-found-error'
import { BadRequestError } from './routes/errors/bad-request-error'

const jwtPayloadSchema = t.Object({
  sub: t.String(),
  restaurantId: t.Optional(t.String()),
  role: t.Optional(
    t.Union([
      t.Literal('admin'),
      t.Literal('manager'),
      t.Literal('kitchen'),
      t.Literal('delivery'),
      t.Literal('customer'),
    ]),
  ),
  iat: t.Optional(t.Number()),
  exp: t.Optional(t.Number()),
})

export function buildAuthCookieOptions(apiBaseUrl: string) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: apiBaseUrl.startsWith('https://'),
    maxAge: 7 * 86400,
    path: '/',
  }
}

export const authentication = new Elysia()
  .error({
    UNAUTHORIZED: UnauthorizedError,
    NOT_A_MANAGER: NotAManagerError,
    FORBIDDEN: ForbiddenError,
    NOT_FOUND: NotFoundError,
    BAD_REQUEST: BadRequestError,
  })
  .onError(({ code, error, set }) => {
    const errorCode =
      typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : code

    if (error instanceof UnauthorizedError || code === 'UNAUTHORIZED') {
      set.status = 401
      return { code: errorCode, message: error.message }
    }

    if (error instanceof NotAManagerError || code === 'NOT_A_MANAGER') {
      set.status = 401
      return { code: errorCode, message: error.message }
    }

    if (error instanceof ForbiddenError || code === 'FORBIDDEN') {
      set.status = 403
      return { code: errorCode, message: error.message }
    }

    if (error instanceof NotFoundError || code === 'NOT_FOUND') {
      set.status = 404
      return { code: errorCode, message: error.message }
    }

    if (error instanceof BadRequestError || code === 'BAD_REQUEST') {
      set.status = 400
      return { code: errorCode, message: error.message }
    }
  })
  .use(
    jwt({
      name: 'jwt',
      secret: env.JWT_SECRET_KEY,
      exp: '7d',
    }),
  )
  .use(cookie())
  .derive(({ jwt, cookie, setCookie }) => {
    return {
      getCurrentUser: async () => {
        const payload = await jwt.verify(cookie.auth)
        if (!payload || typeof payload.sub !== 'string') {
          throw new UnauthorizedError()
        }

        return payload as {
          sub: string
          restaurantId?: string
          role?: 'admin' | 'manager' | 'kitchen' | 'delivery' | 'customer'
        }
      },
      signUser: async (payload: Static<typeof jwtPayloadSchema>) => {
        const iat = Math.floor(Date.now() / 1000)
        setCookie(
          'auth',
          await jwt.sign({ ...payload, iat } as any),
          buildAuthCookieOptions(env.API_BASE_URL),
        )
      },
      signOut: () => {
        setCookie('auth', '', {
          ...buildAuthCookieOptions(env.API_BASE_URL),
          maxAge: 0,
          expires: new Date(0),
        })
      },
    }
  })
  .derive(({ getCurrentUser }) => {
    return {
      getManagedRestaurantId: async () => {
        const { restaurantId, role } = await getCurrentUser()
        if (!restaurantId || (role !== 'manager' && role !== 'admin')) {
          throw new NotAManagerError()
        }
        return restaurantId
      },
      getRestaurantId: async () => {
        const { restaurantId, role } = await getCurrentUser()
        if (
          !restaurantId ||
          !role ||
          !['admin', 'manager', 'kitchen', 'delivery'].includes(role)
        ) {
          throw new NotAManagerError()
        }
        return restaurantId
      },
    }
  })
