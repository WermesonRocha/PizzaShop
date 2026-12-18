import { createId } from '@paralleldrive/cuid2'
import { pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'
import { restaurants, users } from '.'

export const staffRoleEnum = pgEnum('staff_role', ['manager', 'kitchen', 'delivery'])

export const staffInvites = pgTable('staff_invites', {
  id: text('id')
    .$defaultFn(() => createId())
    .primaryKey(),
  email: text('email').notNull(),
  role: staffRoleEnum('role').notNull(),
  restaurantId: text('restaurant_id')
    .references(() => restaurants.id, { onDelete: 'cascade' })
    .notNull(),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  invitedBy: text('invited_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow(),
})

export const staffInvitesRelations = relations(staffInvites, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [staffInvites.restaurantId],
    references: [restaurants.id],
  }),
  inviter: one(users, {
    fields: [staffInvites.invitedBy],
    references: [users.id],
  }),
}))