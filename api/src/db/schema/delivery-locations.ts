import { createId } from '@paralleldrive/cuid2'
import { relations } from 'drizzle-orm'
import {
  doublePrecision,
  index,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import { orders } from '.'

export const deliveryLocations = pgTable(
  'delivery_locations',
  {
    id: text('id')
      .$defaultFn(() => createId())
      .primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, {
        onDelete: 'cascade',
      }),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    accuracy: doublePrecision('accuracy'),
    recordedAt: timestamp('recorded_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    orderRecordedAtIndex: index(
      'delivery_locations_order_id_recorded_at_idx',
    ).on(table.orderId, table.recordedAt),
  }),
)

export const deliveryLocationsRelations = relations(
  deliveryLocations,
  ({ one }) => ({
    order: one(orders, {
      fields: [deliveryLocations.orderId],
      references: [orders.id],
    }),
  }),
)
