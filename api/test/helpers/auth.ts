import { createId } from '@paralleldrive/cuid2'
import { Elysia } from 'elysia'
import { db } from '@/db/connection'
import { authLinks } from '@/db/schema'

export async function loginAs<T extends { handle: (request: Request) => any }>(
  app: T,
  userId: string,
): Promise<string> {
  const code = createId()
  await db.insert(authLinks).values({ userId, code })

  const response = await app.handle(
    new Request(
      `http://localhost/auth-links/authenticate?code=${code}&redirect=http://localhost:5173`,
    ),
  )

  const setCookie = response.headers.get('set-cookie') ?? ''
  const match = setCookie.match(/auth=([^;]+)/)
  const value = match ? match[1] : ''

  return `auth=${value}`
}
