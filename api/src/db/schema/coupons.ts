import { createId } from '@paralleldrive/cuid2'
import { boolean, integer, pgEnum, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'
import { restaurants } from './restaurants'

export const discountTypeEnum = pgEnum('discount_type', ['percentage', 'fixed'])

export const coupons = pgTable(
  'coupons',
  {
    id: text('id')
      .$defaultFn(() => createId())
      .primaryKey(),
    code: text('code').notNull(),
    restaurantId: text('restaurant_id')
      .references(() => restaurants.id, { onDelete: 'cascade' })
      .notNull(),
    discountType: discountTypeEnum('discount_type').notNull(),
    discountValue: integer('discount_value').notNull(),
    minOrderValue: integer('min_order_value').notNull().default(0),
    maxDiscount: integer('max_discount'),
    usageLimit: integer('usage_limit'),
    usedCount: integer('used_count').notNull().default(0),
    expiresAt: timestamp('expires_at'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (table) => ({
    uniqueRestaurantCode: unique().on(table.restaurantId, table.code),
  }),
)

export const couponsRelations = relations(coupons, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [coupons.restaurantId],
    references: [restaurants.id],
  }),
}))