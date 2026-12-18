import { beforeEach, describe, expect, it } from 'bun:test'
import { sql } from 'drizzle-orm'
import { db } from '@/db/connection'
import { evaluations } from '@/db/schema'
import { resetDatabase, createUser, createRestaurant } from './helpers/db'

describe('integridade do banco', () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it('enum order_status não contém approved', async () => {
    const result = await db.execute<{ enumlabel: string }>(sql`
      SELECT e.enumlabel
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'order_status'
      ORDER BY e.enumsortorder
    `)
    expect(result.map((row) => row.enumlabel)).toEqual([
      'pending',
      'canceled',
      'processing',
      'delivering',
      'delivered',
    ])
  })

  it('FK evaluations.restaurant_id aponta para restaurants.id', async () => {
    const rows = await db.execute<{ target_table: string }>(sql`
      SELECT ccu.table_name AS target_table
      FROM information_schema.table_constraints tc
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name
      WHERE tc.table_name = 'evaluations'
        AND tc.constraint_type = 'FOREIGN KEY'
        AND tc.constraint_name = 'evaluations_restaurant_id_restaurants_id_fk'
    `)
    expect(rows).toHaveLength(1)
    expect(rows[0].target_table).toBe('restaurants')
  })

  it('rejeita FK para usuário que não é restaurante e aceita restaurante válido', async () => {
    const customer = await createUser({
      name: 'C',
      email: 'c@example.com',
      role: 'customer',
    })
    const manager = await createUser({
      name: 'M',
      email: 'm@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)

    await expect(
      db
        .insert(evaluations)
        .values({
          customerId: customer.id,
          restaurantId: manager.id,
          rate: 5,
        })
        .execute(),
    ).rejects.toThrow()

    await expect(
      db
        .insert(evaluations)
        .values({
          customerId: customer.id,
          restaurantId: restaurant.id,
          rate: 5,
        })
        .execute(),
    ).resolves.toBeDefined()
  })

  it('rejeita inserir pedido com status approved via SQL', async () => {
    const customer = await createUser({
      name: 'C2',
      email: 'c2@example.com',
      role: 'customer',
    })
    const manager = await createUser({
      name: 'M2',
      email: 'm2@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)

    await expect(
      db.execute(sql`
        INSERT INTO orders (id, total_in_cents, customer_id, restaurant_id, status)
        VALUES ('test-approved-order', 100, ${customer.id}, ${restaurant.id}, 'approved')
      `),
    ).rejects.toThrow()
  })
})
