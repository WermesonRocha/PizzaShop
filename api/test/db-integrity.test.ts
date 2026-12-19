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

  it('enum evaluation_status existe com published e hidden', async () => {
    const result = await db.execute<{ enumlabel: string }>(sql`
      SELECT e.enumlabel
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'evaluation_status'
      ORDER BY e.enumsortorder
    `)
    expect(result.map((row) => row.enumlabel)).toEqual(['published', 'hidden'])
  })

  it('colunas novas de evaluations têm defaults e nulabilidade esperados', async () => {
    const rows = await db.execute<{
      column_name: string
      is_nullable: string
      column_default: string | null
    }>(sql`
      SELECT column_name, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'evaluations'
        AND column_name IN (
          'customer_id',
          'restaurant_id',
          'created_at',
          'response',
          'responded_at',
          'status',
          'featured',
          'updated_at'
        )
    `)

    const byName = Object.fromEntries(rows.map((row) => [row.column_name, row]))

    expect(byName.customer_id.is_nullable).toBe('YES')
    expect(byName.restaurant_id.is_nullable).toBe('YES')
    expect(byName.created_at.is_nullable).toBe('YES')

    expect(byName.response.is_nullable).toBe('YES')
    expect(byName.responded_at.is_nullable).toBe('YES')
    expect(byName.status.is_nullable).toBe('NO')
    expect(byName.status.column_default).toBe("'published'::evaluation_status")
    expect(byName.featured.is_nullable).toBe('NO')
    expect(byName.featured.column_default).toBe('false')
    expect(byName.updated_at.is_nullable).toBe('NO')
    expect(byName.updated_at.column_default).toBe('now()')
  })

  it('inserção sem os campos novos recebe defaults published/false/updated_at', async () => {
    const manager = await createUser({
      name: 'M3',
      email: 'm3@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)

    const [row] = await db
      .insert(evaluations)
      .values({ restaurantId: restaurant.id, rate: 5 })
      .returning()

    expect(row.status).toBe('published')
    expect(row.featured).toBe(false)
    expect(row.response).toBeNull()
    expect(row.respondedAt).toBeNull()
    expect(row.updatedAt).toBeInstanceOf(Date)
  })

  it('linha existente recebe defaults ao aplicar as colunas da migration 0009', async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        CREATE TEMP TABLE evaluations_migration_check (
          id text PRIMARY KEY,
          rate integer NOT NULL
        ) ON COMMIT DROP
      `)
      await tx.execute(sql`
        INSERT INTO evaluations_migration_check (id, rate)
        VALUES ('legacy-row', 4)
      `)
      await tx.execute(sql`
        ALTER TABLE evaluations_migration_check
          ADD COLUMN response text,
          ADD COLUMN responded_at timestamp,
          ADD COLUMN status evaluation_status DEFAULT 'published' NOT NULL,
          ADD COLUMN featured boolean DEFAULT false NOT NULL,
          ADD COLUMN updated_at timestamp DEFAULT now() NOT NULL
      `)

      const rows = await tx.execute<{
        status: string
        featured: boolean
        updated_at: Date | string
        response: string | null
        responded_at: Date | string | null
      }>(sql`
        SELECT status, featured, updated_at, response, responded_at
        FROM evaluations_migration_check
        WHERE id = 'legacy-row'
      `)

      expect(rows).toHaveLength(1)
      expect(rows[0].status).toBe('published')
      expect(rows[0].featured).toBe(false)
      expect(rows[0].response).toBeNull()
      expect(rows[0].responded_at).toBeNull()
      expect(rows[0].updated_at).toBeInstanceOf(Date)
    })
  })

  it('CHECK evaluations_featured_requires_published rejeita hidden + featured e aceita combinações válidas', async () => {
    const manager = await createUser({
      name: 'M4',
      email: 'm4@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)

    await expect(
      db.execute(sql`
        INSERT INTO evaluations (id, restaurant_id, rate, status, featured)
        VALUES ('hidden-featured', ${restaurant.id}, 5, 'hidden', true)
      `),
    ).rejects.toThrow(/evaluations_featured_requires_published/)

    await expect(
      db.execute(sql`
        INSERT INTO evaluations (id, restaurant_id, rate, status, featured)
        VALUES ('published-featured', ${restaurant.id}, 5, 'published', true)
      `),
    ).resolves.toBeDefined()

    await expect(
      db.execute(sql`
        INSERT INTO evaluations (id, restaurant_id, rate, status, featured)
        VALUES ('hidden-not-featured', ${restaurant.id}, 5, 'hidden', false)
      `),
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
