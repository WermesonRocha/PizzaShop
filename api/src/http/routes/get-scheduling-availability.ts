import Elysia, { t } from 'elysia'
import { and, eq, gte, lt, ne } from 'drizzle-orm'
import { env } from '@/env'
import { db } from '@/db/connection'
import { orders } from '@/db/schema'
import { createRateLimiter } from '../rate-limit'

export const SCHEDULING_WINDOW_MINUTES = 30
export const SCHEDULING_MIN_LEAD_MINUTES = 30

export interface ZonedDateParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    formatterCache.set(timeZone, formatter)
  }
  return formatter
}

export function getZonedDateParts(
  date: Date,
  timeZone: string = env.TZ,
): ZonedDateParts {
  const values: Record<string, number> = {}

  for (const part of getFormatter(timeZone).formatToParts(date)) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value)
    }
  }

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  }
}

export function formatLocalDate(date: Date, timeZone: string = env.TZ): string {
  const parts = getZonedDateParts(date, timeZone)
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-${pad(parts.day)}`
}

export function getLocalDayOfWeek(localDate: string): number {
  const [yearValue, monthValue, day] = localDate.split('-').map(Number)
  let year = yearValue
  const month = monthValue
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4]

  if (month < 3) {
    year -= 1
  }

  return (
    (year +
      Math.floor(year / 4) -
      Math.floor(year / 100) +
      Math.floor(year / 400) +
      offsets[month - 1] +
      day) %
    7
  )
}

function getTimeZoneOffsetMinutes(
  date: Date,
  timeZone: string = env.TZ,
): number {
  const parts = getZonedDateParts(date, timeZone)
  const localAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
  const instantSeconds = Math.floor(date.getTime() / 1000) * 1000

  return Math.round((localAsUtc - instantSeconds) / 60000)
}

export function localDateTimeToInstant(
  localDate: string,
  minutesOfDay: number,
  timeZone: string = env.TZ,
): Date {
  const [year, month, day] = localDate.split('-').map(Number)
  const hour = Math.floor(minutesOfDay / 60)
  const minute = minutesOfDay % 60
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  const initialOffset = getTimeZoneOffsetMinutes(new Date(utcGuess), timeZone)
  let instant = utcGuess - initialOffset * 60000
  const actualOffset = getTimeZoneOffsetMinutes(new Date(instant), timeZone)

  if (actualOffset !== initialOffset) {
    instant = utcGuess - actualOffset * 60000
  }

  return new Date(instant)
}

export function formatWithOffset(
  date: Date,
  timeZone: string = env.TZ,
): string {
  const parts = getZonedDateParts(date, timeZone)
  const offsetMinutes = getTimeZoneOffsetMinutes(date, timeZone)
  const sign = offsetMinutes < 0 ? '-' : '+'
  const absoluteOffset = Math.abs(offsetMinutes)
  const pad = (value: number, length = 2) => String(value).padStart(length, '0')

  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}${sign}${pad(Math.floor(absoluteOffset / 60))}:${pad(absoluteOffset % 60)}`
}

function parseTimeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!match) {
    return null
  }

  return Number(match[1]) * 60 + Number(match[2])
}

function isValidLocalDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) {
    return false
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (month < 1 || month > 12 || day < 1) {
    return false
  }

  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const daysInMonth = [
    31,
    isLeapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1]

  return day <= daysInMonth
}

function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim()
    if (first) {
      return first
    }
  }

  return (
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    'unknown'
  )
}

export const schedulingAvailabilityRateLimiter = createRateLimiter({
  limit: 60,
  windowMs: 60 * 1000,
})

export const getSchedulingAvailability = new Elysia()
  .onError(({ code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .get(
    '/restaurants/:restaurantId/scheduling-availability',
    async ({ params, query, set, request }) => {
      const { restaurantId } = params
      const { date } = query

      if (!isValidLocalDate(date)) {
        set.status = 422
        return { code: 'VALIDATION' }
      }

      const rateLimit = schedulingAvailabilityRateLimiter.check(
        `${getClientIp(request)}:${restaurantId}:${date}`,
      )
      if (!rateLimit.allowed) {
        set.status = 429
        return {
          code: 'TOO_MANY_REQUESTS',
          message: 'Muitas solicitações. Tente novamente em instantes.',
        }
      }

      const restaurant = await db.query.restaurants.findFirst({
        where: (fields, { eq }) => eq(fields.id, restaurantId),
      })

      if (!restaurant) {
        set.status = 404
        return { code: 'NOT_FOUND', message: 'Restaurant not found.' }
      }

      if (!restaurant.schedulingEnabled) {
        return { enabled: false, windows: [] }
      }

      const now = new Date()
      const today = formatLocalDate(now)

      if (date !== today) {
        return { enabled: true, windows: [] }
      }

      if (restaurant.isManuallyClosed) {
        return { enabled: true, windows: [] }
      }

      const dayOfWeek = getLocalDayOfWeek(date)
      const openingHours = await db.query.restaurantOpeningHours.findFirst({
        where: (fields, { eq, and }) =>
          and(
            eq(fields.restaurantId, restaurantId),
            eq(fields.dayOfWeek, dayOfWeek),
          ),
      })

      if (!openingHours || openingHours.closed) {
        return { enabled: true, windows: [] }
      }

      const openMinutes = parseTimeToMinutes(openingHours.openTime)
      const closeMinutes = parseTimeToMinutes(openingHours.closeTime)

      if (
        openMinutes === null ||
        closeMinutes === null ||
        closeMinutes <= openMinutes
      ) {
        return { enabled: true, windows: [] }
      }

      const leadCutoff = new Date(
        now.getTime() + SCHEDULING_MIN_LEAD_MINUTES * 60 * 1000,
      )
      const capacity = restaurant.schedulingCapacityPerWindow
      const windows: { start: Date; end: Date }[] = []

      for (
        let startMinutes = openMinutes;
        startMinutes < closeMinutes;
        startMinutes += SCHEDULING_WINDOW_MINUTES
      ) {
        const endMinutes = Math.min(
          startMinutes + SCHEDULING_WINDOW_MINUTES,
          closeMinutes,
        )
        const start = localDateTimeToInstant(date, startMinutes)
        const end = localDateTimeToInstant(date, endMinutes)

        if (end.getTime() > leadCutoff.getTime()) {
          windows.push({ start, end })
        }
      }

      if (windows.length === 0) {
        return { enabled: true, windows: [] }
      }

      const firstWindowStart = windows[0].start
      const lastWindowEnd = windows[windows.length - 1].end
      const scheduledOrders = await db
        .select({ scheduledAt: orders.scheduledAt })
        .from(orders)
        .where(
          and(
            eq(orders.restaurantId, restaurantId),
            ne(orders.status, 'canceled'),
            gte(orders.scheduledAt, firstWindowStart),
            lt(orders.scheduledAt, lastWindowEnd),
          ),
        )

      return {
        enabled: true,
        windows: windows.map((window) => {
          const startMs = window.start.getTime()
          const endMs = window.end.getTime()
          const booked = scheduledOrders.filter((order) => {
            if (!order.scheduledAt) {
              return false
            }
            const scheduledAtMs = order.scheduledAt.getTime()
            return scheduledAtMs >= startMs && scheduledAtMs < endMs
          }).length

          return {
            start: formatWithOffset(window.start),
            end: formatWithOffset(window.end),
            capacity,
            booked,
            available: Math.max(0, capacity - booked),
          }
        }),
      }
    },
    {
      params: t.Object({
        restaurantId: t.String(),
      }),
      query: t.Object({
        date: t.String({ format: 'date' }),
      }),
    },
  )
