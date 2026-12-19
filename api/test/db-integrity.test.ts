import { beforeEach, describe, expect, it } from 'bun:test'
import { sql } from 'drizzle-orm'
import { db } from '@/db/connection'
import { deliveryLocations, evaluations, orders } from '@/db/schema'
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

  it('colunas de agendamento têm tipos, nulabilidade e defaults esperados', async () => {
    const rows = await db.execute<{
      table_name: string
      column_name: string
      data_type: string
      is_nullable: string
      column_default: string | null
    }>(sql`
      SELECT table_name, column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE (table_name = 'orders' AND column_name = 'scheduled_at')
        OR (
          table_name = 'restaurants'
          AND column_name IN (
            'scheduling_enabled',
            'scheduling_capacity_per_window'
          )
        )
    `)

    const byTableAndName = Object.fromEntries(
      rows.map((row) => [`${row.table_name}.${row.column_name}`, row]),
    )

    const scheduledAt = byTableAndName['orders.scheduled_at']
    expect(scheduledAt.data_type).toBe('timestamp with time zone')
    expect(scheduledAt.is_nullable).toBe('YES')
    expect(scheduledAt.column_default).toBeNull()

    const schedulingEnabled = byTableAndName['restaurants.scheduling_enabled']
    expect(schedulingEnabled.data_type).toBe('boolean')
    expect(schedulingEnabled.is_nullable).toBe('NO')
    expect(schedulingEnabled.column_default).toBe('false')

    const capacity =
      byTableAndName['restaurants.scheduling_capacity_per_window']
    expect(capacity.data_type).toBe('integer')
    expect(capacity.is_nullable).toBe('NO')
    expect(capacity.column_default).toBe('5')
  })

  it('índice orders_restaurant_id_scheduled_at_idx cobre (restaurant_id, scheduled_at)', async () => {
    const rows = await db.execute<{
      indexname: string
      indexdef: string
    }>(sql`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'orders'
        AND indexname = 'orders_restaurant_id_scheduled_at_idx'
    `)

    expect(rows).toHaveLength(1)
    expect(rows[0].indexdef).toMatch(
      /ON public\.orders USING btree \(restaurant_id, scheduled_at\)$/,
    )
  })

  it('CHECK de capacidade rejeita 0 e 101 e aceita 1, 5 e 100', async () => {
    const manager = await createUser({
      name: 'M5',
      email: 'm5@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)

    expect(restaurant.schedulingEnabled).toBe(false)
    expect(restaurant.schedulingCapacityPerWindow).toBe(5)

    await expect(
      db.execute(sql`
        UPDATE restaurants
        SET scheduling_capacity_per_window = 0
        WHERE id = ${restaurant.id}
      `),
    ).rejects.toThrow(/restaurants_scheduling_capacity_per_window_check/)

    await expect(
      db.execute(sql`
        UPDATE restaurants
        SET scheduling_capacity_per_window = 101
        WHERE id = ${restaurant.id}
      `),
    ).rejects.toThrow(/restaurants_scheduling_capacity_per_window_check/)

    for (const capacity of [1, 5, 100]) {
      await expect(
        db.execute(sql`
          UPDATE restaurants
          SET scheduling_capacity_per_window = ${capacity}
          WHERE id = ${restaurant.id}
        `),
      ).resolves.toBeDefined()
    }
  })

  it('pedido novo recebe scheduledAt nulo e restaurante novo recebe defaults de agendamento', async () => {
    const customer = await createUser({
      name: 'C5',
      email: 'c5@example.com',
      role: 'customer',
    })
    const manager = await createUser({
      name: 'M6',
      email: 'm6@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)

    expect(restaurant.schedulingEnabled).toBe(false)
    expect(restaurant.schedulingCapacityPerWindow).toBe(5)

    const [order] = await db
      .insert(orders)
      .values({
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
      })
      .returning()

    expect(order.scheduledAt).toBeNull()
  })

  it('linhas existentes recebem scheduledAt nulo e defaults de agendamento na migration 0010', async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        CREATE TEMP TABLE restaurants_migration_check (
          id text PRIMARY KEY,
          name text NOT NULL
        ) ON COMMIT DROP
      `)
      await tx.execute(sql`
        CREATE TEMP TABLE orders_migration_check (
          id text PRIMARY KEY,
          total_in_cents integer NOT NULL
        ) ON COMMIT DROP
      `)
      await tx.execute(sql`
        INSERT INTO restaurants_migration_check (id, name)
        VALUES ('legacy-restaurant', 'Legacy')
      `)
      await tx.execute(sql`
        INSERT INTO orders_migration_check (id, total_in_cents)
        VALUES ('legacy-order', 1500)
      `)
      await tx.execute(sql`
        ALTER TABLE restaurants_migration_check
          ADD COLUMN scheduling_enabled boolean DEFAULT false NOT NULL,
          ADD COLUMN scheduling_capacity_per_window integer DEFAULT 5 NOT NULL
      `)
      await tx.execute(sql`
        ALTER TABLE orders_migration_check
          ADD COLUMN scheduled_at timestamp with time zone
      `)

      const restaurantsRows = await tx.execute<{
        scheduling_enabled: boolean
        scheduling_capacity_per_window: number
      }>(sql`
        SELECT scheduling_enabled, scheduling_capacity_per_window
        FROM restaurants_migration_check
        WHERE id = 'legacy-restaurant'
      `)
      const ordersRows = await tx.execute<{
        scheduled_at: Date | string | null
      }>(sql`
        SELECT scheduled_at
        FROM orders_migration_check
        WHERE id = 'legacy-order'
      `)

      expect(restaurantsRows).toHaveLength(1)
      expect(restaurantsRows[0].scheduling_enabled).toBe(false)
      expect(restaurantsRows[0].scheduling_capacity_per_window).toBe(5)
      expect(ordersRows).toHaveLength(1)
      expect(ordersRows[0].scheduled_at).toBeNull()
    })
  })

  it('colunas de rastreamento têm tipos, nulabilidade e defaults esperados', async () => {
    const rows = await db.execute<{
      table_name: string
      column_name: string
      data_type: string
      is_nullable: string
      column_default: string | null
    }>(sql`
      SELECT table_name, column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE (
        table_name = 'orders'
        AND column_name IN (
          'delivery_address',
          'delivery_latitude',
          'delivery_longitude',
          'assigned_delivery_person_id'
        )
      )
        OR (
          table_name = 'restaurants'
          AND column_name = 'tracking_enabled'
        )
        OR table_name = 'delivery_locations'
    `)

    const byTableAndName = Object.fromEntries(
      rows.map((row) => [`${row.table_name}.${row.column_name}`, row]),
    )

    const deliveryAddress = byTableAndName['orders.delivery_address']
    expect(deliveryAddress.data_type).toBe('text')
    expect(deliveryAddress.is_nullable).toBe('YES')
    expect(deliveryAddress.column_default).toBeNull()

    const deliveryLatitude = byTableAndName['orders.delivery_latitude']
    expect(deliveryLatitude.data_type).toBe('double precision')
    expect(deliveryLatitude.is_nullable).toBe('YES')
    expect(deliveryLatitude.column_default).toBeNull()

    const deliveryLongitude = byTableAndName['orders.delivery_longitude']
    expect(deliveryLongitude.data_type).toBe('double precision')
    expect(deliveryLongitude.is_nullable).toBe('YES')
    expect(deliveryLongitude.column_default).toBeNull()

    const assigned = byTableAndName['orders.assigned_delivery_person_id']
    expect(assigned.data_type).toBe('text')
    expect(assigned.is_nullable).toBe('YES')
    expect(assigned.column_default).toBeNull()

    const trackingEnabled = byTableAndName['restaurants.tracking_enabled']
    expect(trackingEnabled.data_type).toBe('boolean')
    expect(trackingEnabled.is_nullable).toBe('NO')
    expect(trackingEnabled.column_default).toBe('false')

    expect(byTableAndName['delivery_locations.id'].is_nullable).toBe('NO')
    expect(byTableAndName['delivery_locations.order_id'].data_type).toBe('text')
    expect(byTableAndName['delivery_locations.order_id'].is_nullable).toBe('NO')
    expect(byTableAndName['delivery_locations.latitude'].data_type).toBe(
      'double precision',
    )
    expect(byTableAndName['delivery_locations.latitude'].is_nullable).toBe('NO')
    expect(byTableAndName['delivery_locations.longitude'].data_type).toBe(
      'double precision',
    )
    expect(byTableAndName['delivery_locations.longitude'].is_nullable).toBe(
      'NO',
    )
    expect(byTableAndName['delivery_locations.accuracy'].data_type).toBe(
      'double precision',
    )
    expect(byTableAndName['delivery_locations.accuracy'].is_nullable).toBe(
      'YES',
    )
    expect(
      byTableAndName['delivery_locations.accuracy'].column_default,
    ).toBeNull()
    expect(byTableAndName['delivery_locations.recorded_at'].data_type).toBe(
      'timestamp with time zone',
    )
    expect(byTableAndName['delivery_locations.recorded_at'].is_nullable).toBe(
      'NO',
    )
    expect(
      byTableAndName['delivery_locations.recorded_at'].column_default,
    ).toBe('now()')
  })

  it('FKs de rastreamento apontam para as tabelas e ações esperadas', async () => {
    const rows = await db.execute<{
      constraint_name: string
      target_table: string
      delete_rule: string
    }>(sql`
      SELECT
        tc.constraint_name,
        ccu.table_name AS target_table,
        rc.delete_rule
      FROM information_schema.table_constraints tc
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name
      JOIN information_schema.referential_constraints rc
        ON rc.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.constraint_name IN (
          'orders_assigned_delivery_person_id_users_id_fk',
          'delivery_locations_order_id_orders_id_fk'
        )
    `)

    const byName = Object.fromEntries(
      rows.map((row) => [row.constraint_name, row]),
    )

    expect(byName.orders_assigned_delivery_person_id_users_id_fk).toMatchObject(
      {
        target_table: 'users',
        delete_rule: 'SET NULL',
      },
    )
    expect(byName.delivery_locations_order_id_orders_id_fk).toMatchObject({
      target_table: 'orders',
      delete_rule: 'CASCADE',
    })
  })

  it('índice delivery_locations_order_id_recorded_at_idx cobre (order_id, recorded_at)', async () => {
    const rows = await db.execute<{
      indexname: string
      indexdef: string
    }>(sql`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'delivery_locations'
        AND indexname = 'delivery_locations_order_id_recorded_at_idx'
    `)

    expect(rows).toHaveLength(1)
    expect(rows[0].indexdef).toMatch(
      /ON public\.delivery_locations USING btree \(order_id, recorded_at\)$/,
    )
  })

  it('defaults de rastreamento e cascata de delivery_locations funcionam', async () => {
    const customer = await createUser({
      name: 'C6',
      email: 'c6@example.com',
      role: 'customer',
    })
    const manager = await createUser({
      name: 'M7',
      email: 'm7@example.com',
      role: 'manager',
    })
    const restaurant = await createRestaurant(manager.id)

    expect(restaurant.trackingEnabled).toBe(false)

    const [order] = await db
      .insert(orders)
      .values({
        customerId: customer.id,
        restaurantId: restaurant.id,
        totalInCents: 1000,
      })
      .returning()

    expect(order.deliveryAddress).toBeNull()
    expect(order.deliveryLatitude).toBeNull()
    expect(order.deliveryLongitude).toBeNull()
    expect(order.assignedDeliveryPersonId).toBeNull()

    const [location] = await db
      .insert(deliveryLocations)
      .values({
        orderId: order.id,
        latitude: -23.5505,
        longitude: -46.6333,
      })
      .returning()

    expect(location.id).toBeTruthy()
    expect(location.orderId).toBe(order.id)
    expect(location.latitude).toBe(-23.5505)
    expect(location.longitude).toBe(-46.6333)
    expect(location.accuracy).toBeNull()
    expect(location.recordedAt).toBeInstanceOf(Date)

    await db.execute(sql`DELETE FROM orders WHERE id = ${order.id}`)

    const remaining = await db.execute<{ id: string }>(sql`
      SELECT id FROM delivery_locations WHERE id = ${location.id}
    `)
    expect(remaining).toHaveLength(0)
  })

  it('linhas existentes recebem defaults de rastreamento na migration 0011', async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        CREATE TEMP TABLE restaurants_tracking_check (
          id text PRIMARY KEY,
          name text NOT NULL
        ) ON COMMIT DROP
      `)
      await tx.execute(sql`
        CREATE TEMP TABLE orders_tracking_check (
          id text PRIMARY KEY,
          total_in_cents integer NOT NULL
        ) ON COMMIT DROP
      `)
      await tx.execute(sql`
        INSERT INTO restaurants_tracking_check (id, name)
        VALUES ('legacy-restaurant', 'Legacy')
      `)
      await tx.execute(sql`
        INSERT INTO orders_tracking_check (id, total_in_cents)
        VALUES ('legacy-order', 1500)
      `)
      await tx.execute(sql`
        ALTER TABLE restaurants_tracking_check
          ADD COLUMN tracking_enabled boolean DEFAULT false NOT NULL
      `)
      await tx.execute(sql`
        ALTER TABLE orders_tracking_check
          ADD COLUMN delivery_address text,
          ADD COLUMN delivery_latitude double precision,
          ADD COLUMN delivery_longitude double precision,
          ADD COLUMN assigned_delivery_person_id text
      `)

      const restaurantsRows = await tx.execute<{
        tracking_enabled: boolean
      }>(sql`
        SELECT tracking_enabled
        FROM restaurants_tracking_check
        WHERE id = 'legacy-restaurant'
      `)
      const ordersRows = await tx.execute<{
        delivery_address: string | null
        delivery_latitude: number | null
        delivery_longitude: number | null
        assigned_delivery_person_id: string | null
      }>(sql`
        SELECT
          delivery_address,
          delivery_latitude,
          delivery_longitude,
          assigned_delivery_person_id
        FROM orders_tracking_check
        WHERE id = 'legacy-order'
      `)

      expect(restaurantsRows).toHaveLength(1)
      expect(restaurantsRows[0].tracking_enabled).toBe(false)
      expect(ordersRows).toHaveLength(1)
      expect(ordersRows[0].delivery_address).toBeNull()
      expect(ordersRows[0].delivery_latitude).toBeNull()
      expect(ordersRows[0].delivery_longitude).toBeNull()
      expect(ordersRows[0].assigned_delivery_person_id).toBeNull()
    })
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
