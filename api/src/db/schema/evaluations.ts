import { createId } from '@paralleldrive/cuid2'
import { relations, sql } from 'drizzle-orm'
import {
  boolean,
  check,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import { restaurants, users } from '.'

export const evaluationStatusEnum = pgEnum('evaluation_status', [
  'published',
  'hidden',
])

export const evaluations = pgTable(
  'evaluations',
  {
    id: text('id')
      .$defaultFn(() => createId())
      .primaryKey(),
    customerId: text('customer_id').references(() => users.id),
    restaurantId: text('restaurant_id').references(() => restaurants.id, {
      onDelete: 'cascade',
    }),
    rate: integer('rate').notNull(),
    comment: text('comment'),
    response: text('response'),
    respondedAt: timestamp('responded_at'),
    status: evaluationStatusEnum('status').default('published').notNull(),
    featured: boolean('featured').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    featuredRequiresPublished: check(
      'evaluations_featured_requires_published',
      sql`${table.status} = 'published' OR ${table.featured} = false`,
    ),
  }),
)

export const evaluationsRelations = relations(evaluations, ({ one }) => ({
  customer: one(users, {
    fields: [evaluations.customerId],
    references: [users.id],
  }),
  restaurant: one(restaurants, {
    fields: [evaluations.restaurantId],
    references: [restaurants.id],
  }),
}))
