import { createId } from '@paralleldrive/cuid2'
import { boolean, integer, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'
import { restaurants } from './restaurants'

export const restaurantOpeningHours = pgTable(
  'restaurant_opening_hours',
  {
    id: text('id')
      .$defaultFn(() => createId())
      .primaryKey(),
    restaurantId: text('restaurant_id')
      .references(() => restaurants.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(),
    openTime: text('open_time').notNull(),
    closeTime: text('close_time').notNull(),
    closed: boolean('closed').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  (table) => ({
    uniqueRestaurantDay: unique().on(table.restaurantId, table.dayOfWeek),
  }),
)

export const restaurantOpeningHoursRelations = relations(
  restaurantOpeningHours,
  ({ one }) => ({
    restaurant: one(restaurants, {
      fields: [restaurantOpeningHours.restaurantId],
      references: [restaurants.id],
    }),
  }),
)