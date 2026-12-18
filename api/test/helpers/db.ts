import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { sql } from 'drizzle-orm'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { db } from '@/db/connection'
import { users, restaurants } from '@/db/schema'
import path from 'path'

export type User = typeof users.$inferSelect
export type Restaurant = typeof restaurants.$inferSelect

export async function prepareTestDatabase(): Promise<void> {
  const url = process.env.DB_URL as string
  const client = postgres(url, { max: 1 })
  try {
    const database = drizzle(client)
    await migrate(database, {
      migrationsFolder: path.resolve(import.meta.dir, '../../drizzle'),
    })
  } finally {
    await client.end()
  }
}

export async function resetDatabase(): Promise<void> {
  await db.execute(
    sql.raw(
      'TRUNCATE TABLE order_items, orders, evaluations, products, restaurant_opening_hours, restaurants, auth_links, users RESTART IDENTITY CASCADE',
    ),
  )
}

export async function createUser(input: {
  name: string
  email: string
  role?: 'manager' | 'customer'
  phone?: string
}): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      role: input.role ?? 'customer',
      phone: input.phone,
    })
    .returning()

  return user as User
}

export async function createRestaurant(
  managerId: string,
  name?: string,
): Promise<Restaurant> {
  const [restaurant] = await db
    .insert(restaurants)
    .values({ name: name ?? 'Pizza Shop', managerId })
    .returning()

  return restaurant as Restaurant
}
