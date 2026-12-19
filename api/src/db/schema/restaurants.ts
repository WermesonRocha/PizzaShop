import { createId } from '@paralleldrive/cuid2'
import { relations, sql } from 'drizzle-orm'
import {
  boolean,
  check,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import { users } from './users'
import { orders, products } from '.'

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id')
      .$defaultFn(() => createId())
      .primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    managerId: text('manager_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    isManuallyClosed: boolean('is_manually_closed').notNull().default(false),
    autoPrintOnApprove: boolean('auto_print_on_approve')
      .notNull()
      .default(false),
    schedulingEnabled: boolean('scheduling_enabled').notNull().default(false),
    schedulingCapacityPerWindow: integer('scheduling_capacity_per_window')
      .notNull()
      .default(5),
    trackingEnabled: boolean('tracking_enabled').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (table) => ({
    schedulingCapacityPerWindowCheck: check(
      'restaurants_scheduling_capacity_per_window_check',
      sql`${table.schedulingCapacityPerWindow} BETWEEN 1 AND 100`,
    ),
  }),
)

export const restaurantsRelations = relations(restaurants, ({ one, many }) => ({
  manager: one(users, {
    fields: [restaurants.managerId],
    references: [users.id],
    relationName: 'restaurantManager',
  }),
  orders: many(orders),
  products: many(products),
}))
