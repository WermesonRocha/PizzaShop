import { createId } from '@paralleldrive/cuid2'
import {
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'
import { restaurants, users } from '.'
import { deliveryLocations } from './delivery-locations'
import { orderItems } from './order-items'

export const orderStatusEnum = pgEnum('order_status', [
  'pending',
  'canceled',
  'processing',
  'delivering',
  'delivered',
])

export const orders = pgTable(
  'orders',
  {
    id: text('id')
      .$defaultFn(() => createId())
      .primaryKey(),
    customerId: text('customer_id')
      .references(() => users.id, {
        onDelete: 'set null',
      })
      .notNull(),
    restaurantId: text('restaurant_id')
      .references(() => restaurants.id, {
        onDelete: 'set null',
      })
      .notNull(),
    status: orderStatusEnum('status').default('pending').notNull(),
    totalInCents: integer('total_in_cents').notNull(),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    deliveryAddress: text('delivery_address'),
    deliveryLatitude: doublePrecision('delivery_latitude'),
    deliveryLongitude: doublePrecision('delivery_longitude'),
    assignedDeliveryPersonId: text('assigned_delivery_person_id').references(
      () => users.id,
      {
        onDelete: 'set null',
      },
    ),
    createdAt: timestamp('created_at').defaultNow(),
  },
  (table) => ({
    restaurantScheduledAtIndex: index(
      'orders_restaurant_id_scheduled_at_idx',
    ).on(table.restaurantId, table.scheduledAt),
  }),
)

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(users, {
    fields: [orders.customerId],
    references: [users.id],
  }),
  restaurant: one(restaurants, {
    fields: [orders.restaurantId],
    references: [restaurants.id],
  }),
  orderItems: many(orderItems),
  deliveryLocations: many(deliveryLocations),
}))
