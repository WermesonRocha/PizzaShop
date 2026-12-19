import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { eq, sql } from 'drizzle-orm'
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
      'TRUNCATE TABLE order_items, orders, evaluations, products, restaurant_opening_hours, staff_invites, coupons, restaurants, auth_links, users RESTART IDENTITY CASCADE',
    ),
  )
}

export async function createUser(input: {
  name: string
  email: string
  phone?: string
  restaurantId?: string
  role?: 'admin' | 'customer' | 'delivery' | 'kitchen' | 'manager'
}): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      phone: input.phone,
      restaurantId: input.restaurantId,
      role: input.role ?? 'customer',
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

  await db
    .update(users)
    .set({ restaurantId: restaurant.id })
    .where(eq(users.id, managerId))

  return restaurant as Restaurant
}
