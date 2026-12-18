import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { restaurantOpeningHours, restaurants } from '@/db/schema'
import { eq } from 'drizzle-orm'

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/

function computeStatus(
  isManuallyClosed: boolean,
  hours: { dayOfWeek: number; openTime: string; closeTime: string; closed: boolean }[],
): 'open' | 'closed' {
  if (isManuallyClosed) return 'closed'
  const now = new Date()
  const day = hours.find((h) => h.dayOfWeek === now.getDay())
  if (!day || day.closed) return 'closed'
  const [oh, om] = day.openTime.split(':').map(Number)
  const [ch, cm] = day.closeTime.split(':').map(Number)
  const minutesNow = now.getHours() * 60 + now.getMinutes()
  const openMinutes = oh * 60 + om
  const closeMinutes = ch * 60 + cm
  return minutesNow >= openMinutes && minutesNow < closeMinutes ? 'open' : 'closed'
}

const DEFAULT_HOURS = Array.from({ length: 7 }, (_, i) => ({
  dayOfWeek: i,
  openTime: '08:00',
  closeTime: '22:00',
  closed: false,
}))

export const openingHours = new Elysia().use(authentication).get(
  '/opening-hours',
  async ({ getManagedRestaurantId }) => {
    const restaurantId = await getManagedRestaurantId()

    const restaurant = await db.query.restaurants.findFirst({
      where: (fields, { eq }) => eq(fields.id, restaurantId),
    })
    if (!restaurant) throw new Error('Restaurant not found.')

    let hours = await db.query.restaurantOpeningHours.findMany({
      where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
      orderBy: (fields, { asc }) => asc(fields.dayOfWeek),
    })

    if (hours.length < 7) {
      const existingDays = new Set(hours.map((h) => h.dayOfWeek))
      const missing = DEFAULT_HOURS.filter((h) => !existingDays.has(h.dayOfWeek))
      if (missing.length > 0) {
        await db
          .insert(restaurantOpeningHours)
          .values(
            missing.map((h) => ({
              restaurantId,
              dayOfWeek: h.dayOfWeek,
              openTime: h.openTime,
              closeTime: h.closeTime,
              closed: h.closed,
            })),
          )
          .onConflictDoNothing()
      }
      hours = await db.query.restaurantOpeningHours.findMany({
        where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
        orderBy: (fields, { asc }) => asc(fields.dayOfWeek),
      })
    }

    return {
      isManuallyClosed: restaurant.isManuallyClosed,
      status: computeStatus(restaurant.isManuallyClosed, hours),
      hours: hours.map((h) => ({
        dayOfWeek: h.dayOfWeek,
        openTime: h.openTime,
        closeTime: h.closeTime,
        closed: h.closed,
      })),
    }
  },
).put(
  '/opening-hours',
  async ({ getManagedRestaurantId, set, body }) => {
    const restaurantId = await getManagedRestaurantId()

    const days = body.hours.map((h) => h.dayOfWeek)
    if (new Set(days).size !== days.length || days.some((d) => d < 0 || d > 6)) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Horários inválidos.' }
    }
    for (const h of body.hours) {
      if (!timeRegex.test(h.openTime) || !timeRegex.test(h.closeTime)) {
        set.status = 400
        return { code: 'BAD_REQUEST', message: 'Formato de hora inválido (HH:mm).' }
      }
      if (!h.closed && h.openTime >= h.closeTime) {
        set.status = 400
        return { code: 'BAD_REQUEST', message: 'Horário de abertura deve ser anterior ao de fechamento.' }
      }
    }

    await db.transaction(async (tx) => {
      if (body.isManuallyClosed !== undefined) {
        await tx
          .update(restaurants)
          .set({ isManuallyClosed: body.isManuallyClosed, updatedAt: new Date() })
          .where(eq(restaurants.id, restaurantId))
      }
      for (const h of body.hours) {
        const existing = await tx.query.restaurantOpeningHours.findFirst({
          where: (fields, { eq, and }) =>
            and(eq(fields.restaurantId, restaurantId), eq(fields.dayOfWeek, h.dayOfWeek)),
        })
        if (existing) {
          await tx
            .update(restaurantOpeningHours)
            .set({
              openTime: h.openTime,
              closeTime: h.closeTime,
              closed: h.closed,
              updatedAt: new Date(),
            })
            .where(eq(restaurantOpeningHours.id, existing.id))
        } else {
          await tx.insert(restaurantOpeningHours).values({
            restaurantId,
            dayOfWeek: h.dayOfWeek,
            openTime: h.openTime,
            closeTime: h.closeTime,
            closed: h.closed,
          })
        }
      }
    })

    set.status = 204
  },
  {
    body: t.Object({
      isManuallyClosed: t.Optional(t.Boolean()),
      hours: t.Array(
        t.Object({
          dayOfWeek: t.Integer({ minimum: 0, maximum: 6 }),
          openTime: t.String({ pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }),
          closeTime: t.String({ pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }),
          closed: t.Boolean(),
        }),
        { minItems: 7, maxItems: 7 },
      ),
    }),
  },
)