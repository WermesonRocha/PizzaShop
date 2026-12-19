import { db } from '@/db/connection'
import { orders, products, restaurants } from '@/db/schema'
import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { orderItems } from '@/db/schema/order-items'
import { ForbiddenError } from './errors/forbidden-error'
import { NotFoundError } from './errors/not-found-error'
import { BadRequestError } from './errors/bad-request-error'
import { and, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm'
import { broadcast } from '../events'
import { geocodeAddress } from './get-order-tracking'
import {
  SCHEDULING_MIN_LEAD_MINUTES,
  SCHEDULING_WINDOW_MINUTES,
  formatLocalDate,
  formatWithOffset,
  getLocalDayOfWeek,
  localDateTimeToInstant,
} from './get-scheduling-availability'

const ISO_DATE_TIME_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/

type Product = typeof products.$inferSelect

interface OrderItemInput {
  productId: string
  quantity: number
}

function parseTimeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!match) {
    return null
  }

  return Number(match[1]) * 60 + Number(match[2])
}

function buildSchedulingWindows(
  localDate: string,
  openMinutes: number,
  closeMinutes: number,
) {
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

    windows.push({
      start: localDateTimeToInstant(localDate, startMinutes),
      end: localDateTimeToInstant(localDate, endMinutes),
    })
  }

  return windows
}

function getRequestedByProduct(items: OrderItemInput[]) {
  const requestedByProduct = new Map<string, number>()

  for (const item of items) {
    requestedByProduct.set(
      item.productId,
      (requestedByProduct.get(item.productId) ?? 0) + item.quantity,
    )
  }

  return requestedByProduct
}

function buildOrderProducts(productsFound: Product[], items: OrderItemInput[]) {
  return items.map((item) => {
    const product = productsFound.find(
      (product) => product.id === item.productId,
    )

    if (!product) {
      throw new BadRequestError(
        'Not all products are available in this restaurant.',
        'PRODUCT_NOT_AVAILABLE',
      )
    }

    return {
      productId: item.productId,
      unitPriceInCents: product.priceInCents,
      quantity: item.quantity,
      subtotalInCents: item.quantity * product.priceInCents,
    }
  })
}

async function resolveDeliveryCoordinates(deliveryAddress?: string) {
  if (!deliveryAddress) {
    return { deliveryLatitude: null, deliveryLongitude: null }
  }

  try {
    const point = await geocodeAddress(deliveryAddress)

    if (!point) {
      return { deliveryLatitude: null, deliveryLongitude: null }
    }

    return {
      deliveryLatitude: point.latitude,
      deliveryLongitude: point.longitude,
    }
  } catch {
    return { deliveryLatitude: null, deliveryLongitude: null }
  }
}

function validateStockAvailability(
  productsFound: Product[],
  requestedByProduct: Map<string, number>,
) {
  for (const [productId, quantity] of requestedByProduct) {
    const product = productsFound.find((p) => p.id === productId)
    if (!product || product.stock < quantity) {
      throw new BadRequestError(
        'Insufficient stock for one or more products.',
        'PRODUCT_OUT_OF_STOCK',
      )
    }
  }
}

export const createOrder = new Elysia()
  .use(authentication)
  .onError(({ code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .post(
    '/restaurants/:restaurantId/orders',
    async ({ params, body, getCurrentUser, set }) => {
      const { restaurantId } = params
      const { items, scheduledAt, deliveryAddress } = body

      let scheduledDate: Date | null = null

      if (scheduledAt !== undefined) {
        if (
          !ISO_DATE_TIME_WITH_OFFSET.test(scheduledAt) ||
          Number.isNaN(new Date(scheduledAt).getTime())
        ) {
          set.status = 422
          return { code: 'VALIDATION' }
        }

        scheduledDate = new Date(scheduledAt)
      }

      const { sub: customerId } = await getCurrentUser()

      const user = await db.query.users.findFirst({
        where: (fields, { eq }) => eq(fields.id, customerId),
      })

      if (!user || user.role !== 'customer') {
        throw new ForbiddenError()
      }

      const restaurant = await db.query.restaurants.findFirst({
        where: (fields, { eq }) => eq(fields.id, restaurantId),
      })

      if (!restaurant) {
        throw new NotFoundError('Restaurant not found.')
      }

      if (scheduledDate) {
        const targetScheduledAt = scheduledDate
        const now = new Date()
        const today = formatLocalDate(now)

        // Validation order follows the API contract: date, lead time,
        // scheduling flag, opening hours, window and capacity.
        if (formatLocalDate(targetScheduledAt) !== today) {
          throw new BadRequestError(
            'Scheduled orders can only be placed for today.',
            'SCHEDULED_DATE_NOT_TODAY',
          )
        }

        const leadCutoff = new Date(
          now.getTime() + SCHEDULING_MIN_LEAD_MINUTES * 60 * 1000,
        )
        if (targetScheduledAt.getTime() < leadCutoff.getTime()) {
          throw new BadRequestError(
            'Scheduled time must be at least 30 minutes from now.',
            'SCHEDULED_TOO_SOON',
          )
        }

        if (!restaurant.schedulingEnabled) {
          throw new BadRequestError(
            'Scheduling is disabled for this restaurant.',
            'SCHEDULING_DISABLED',
          )
        }

        if (restaurant.isManuallyClosed) {
          throw new BadRequestError(
            'Restaurant is closed.',
            'RESTAURANT_CLOSED',
          )
        }

        const dayOfWeek = getLocalDayOfWeek(today)
        const openingHours = await db.query.restaurantOpeningHours.findFirst({
          where: (fields, { eq, and }) =>
            and(
              eq(fields.restaurantId, restaurantId),
              eq(fields.dayOfWeek, dayOfWeek),
            ),
        })

        if (!openingHours || openingHours.closed) {
          throw new BadRequestError(
            'Restaurant is closed.',
            'RESTAURANT_CLOSED',
          )
        }

        const openMinutes = parseTimeToMinutes(openingHours.openTime)
        const closeMinutes = parseTimeToMinutes(openingHours.closeTime)

        if (
          openMinutes === null ||
          closeMinutes === null ||
          closeMinutes <= openMinutes
        ) {
          throw new BadRequestError(
            'Restaurant is closed.',
            'RESTAURANT_CLOSED',
          )
        }

        const dayStart = localDateTimeToInstant(today, openMinutes)
        const dayEnd = localDateTimeToInstant(today, closeMinutes)

        if (
          targetScheduledAt.getTime() < dayStart.getTime() ||
          targetScheduledAt.getTime() >= dayEnd.getTime()
        ) {
          throw new BadRequestError(
            'Restaurant is closed.',
            'RESTAURANT_CLOSED',
          )
        }

        const windows = buildSchedulingWindows(today, openMinutes, closeMinutes)
        const window = windows.find(
          (candidate) =>
            targetScheduledAt.getTime() >= candidate.start.getTime() &&
            targetScheduledAt.getTime() < candidate.end.getTime(),
        )

        if (!window) {
          throw new BadRequestError(
            'Restaurant is closed.',
            'RESTAURANT_CLOSED',
          )
        }

        const productsIds = items.map((item) => item.productId)
        const { deliveryLatitude, deliveryLongitude } =
          await resolveDeliveryCoordinates(deliveryAddress)

        const scheduledResult = await db.transaction(async (tx) => {
          const [lockedRestaurant] = await tx
            .select({
              schedulingEnabled: restaurants.schedulingEnabled,
              schedulingCapacityPerWindow:
                restaurants.schedulingCapacityPerWindow,
            })
            .from(restaurants)
            .where(eq(restaurants.id, restaurantId))
            .for('update')

          if (!lockedRestaurant) {
            throw new NotFoundError('Restaurant not found.')
          }

          if (!lockedRestaurant.schedulingEnabled) {
            throw new BadRequestError(
              'Scheduling is disabled for this restaurant.',
              'SCHEDULING_DISABLED',
            )
          }

          const bookedOrders = await tx
            .select({ id: orders.id })
            .from(orders)
            .where(
              and(
                eq(orders.restaurantId, restaurantId),
                ne(orders.status, 'canceled'),
                gte(orders.scheduledAt, window.start),
                lt(orders.scheduledAt, window.end),
              ),
            )

          if (
            bookedOrders.length >= lockedRestaurant.schedulingCapacityPerWindow
          ) {
            return { status: 'capacity' as const }
          }

          const productsFound = await tx
            .select()
            .from(products)
            .where(
              and(
                eq(products.restaurantId, restaurantId),
                inArray(products.id, productsIds),
              ),
            )

          const requestedByProduct = getRequestedByProduct(items)
          const orderProducts = buildOrderProducts(productsFound, items)

          validateStockAvailability(productsFound, requestedByProduct)

          const totalInCents = orderProducts.reduce((total, orderItem) => {
            return total + orderItem.subtotalInCents
          }, 0)

          const [order] = await tx
            .insert(orders)
            .values({
              totalInCents,
              customerId,
              restaurantId,
              scheduledAt: targetScheduledAt,
              deliveryAddress: deliveryAddress ?? null,
              deliveryLatitude,
              deliveryLongitude,
            })
            .returning({
              id: orders.id,
              createdAt: orders.createdAt,
            })

          await tx.insert(orderItems).values(
            orderProducts.map((orderProduct) => {
              return {
                orderId: order.id,
                productId: orderProduct.productId,
                priceInCents: orderProduct.unitPriceInCents,
                quantity: orderProduct.quantity,
              }
            }),
          )

          // Atomic stock decrement; a failure rolls back the whole order.
          for (const [productId, quantity] of requestedByProduct) {
            const result = await tx.execute(
              sql`UPDATE products SET stock = stock - ${quantity} WHERE id = ${productId} AND stock >= ${quantity} RETURNING id`,
            )
            if (!result || (Array.isArray(result) && result.length === 0)) {
              throw new BadRequestError(
                'Insufficient stock for one or more products.',
                'PRODUCT_OUT_OF_STOCK',
              )
            }
          }

          return {
            status: 'created' as const,
            order,
            totalInCents,
          }
        })

        if (scheduledResult.status === 'capacity') {
          set.status = 409
          return {
            code: 'SCHEDULING_CAPACITY_REACHED',
            message: 'Scheduling capacity reached for this window.',
          }
        }

        broadcast(restaurantId, 'order.created', {
          orderId: scheduledResult.order.id,
          status: 'pending',
          customerName: user.name,
          totalInCents: scheduledResult.totalInCents,
          createdAt: scheduledResult.order.createdAt,
          scheduledAt: formatWithOffset(targetScheduledAt),
        })

        set.status = 201
        return {
          orderId: scheduledResult.order.id,
          scheduledAt: formatWithOffset(targetScheduledAt),
        }
      }

      const openingHours = await db.query.restaurantOpeningHours.findMany({
        where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
      })

      if (openingHours.length > 0) {
        if (restaurant.isManuallyClosed) {
          throw new BadRequestError(
            'Restaurant is closed.',
            'RESTAURANT_CLOSED',
          )
        }
        const now = new Date()
        const day = openingHours.find((h) => h.dayOfWeek === now.getDay())
        if (day?.closed) {
          throw new BadRequestError(
            'Restaurant is closed.',
            'RESTAURANT_CLOSED',
          )
        }
        if (day) {
          const [oh, om] = day.openTime.split(':').map(Number)
          const [ch, cm] = day.closeTime.split(':').map(Number)
          const nowMin = now.getHours() * 60 + now.getMinutes()
          const openMin = oh * 60 + om
          const closeMin = ch * 60 + cm
          if (nowMin < openMin || nowMin >= closeMin) {
            throw new BadRequestError(
              'Restaurant is closed.',
              'RESTAURANT_CLOSED',
            )
          }
        }
      }

      const productsIds = items.map((item) => item.productId)

      const productsFound = await db.query.products.findMany({
        where(fields, { eq, and, inArray }) {
          return and(
            eq(fields.restaurantId, restaurantId),
            inArray(fields.id, productsIds),
          )
        },
      })

      const requestedByProduct = getRequestedByProduct(items)
      const orderProducts = buildOrderProducts(productsFound, items)

      // Validate stock availability before creating the order.
      validateStockAvailability(productsFound, requestedByProduct)

      const totalInCents = orderProducts.reduce((total, orderItem) => {
        return total + orderItem.subtotalInCents
      }, 0)

      const { deliveryLatitude, deliveryLongitude } =
        await resolveDeliveryCoordinates(deliveryAddress)

      const order = await db.transaction(async (tx) => {
        const [createdOrder] = await tx
          .insert(orders)
          .values({
            totalInCents,
            customerId,
            restaurantId,
            deliveryAddress: deliveryAddress ?? null,
            deliveryLatitude,
            deliveryLongitude,
          })
          .returning({
            id: orders.id,
            createdAt: orders.createdAt,
          })

        await tx.insert(orderItems).values(
          orderProducts.map((orderProduct) => {
            return {
              orderId: createdOrder.id,
              productId: orderProduct.productId,
              priceInCents: orderProduct.unitPriceInCents,
              quantity: orderProduct.quantity,
            }
          }),
        )

        // Atomic stock decrement.
        for (const [productId, quantity] of requestedByProduct) {
          const result = await tx.execute(
            sql`UPDATE products SET stock = stock - ${quantity} WHERE id = ${productId} AND stock >= ${quantity} RETURNING id`,
          )
          if (!result || (Array.isArray(result) && result.length === 0)) {
            throw new BadRequestError(
              'Insufficient stock for one or more products.',
              'PRODUCT_OUT_OF_STOCK',
            )
          }
        }

        return createdOrder
      })

      broadcast(restaurantId, 'order.created', {
        orderId: order.id,
        status: 'pending',
        customerName: user.name,
        totalInCents,
        createdAt: order.createdAt,
        scheduledAt: null,
      })

      set.status = 201
      return {
        orderId: order.id,
        scheduledAt: null,
      }
    },
    {
      body: t.Object({
        items: t.Array(
          t.Object({
            productId: t.String({ minLength: 1 }),
            quantity: t.Integer({ minimum: 1, maximum: 99 }),
          }),
          { minItems: 1, maxItems: 50 },
        ),
        scheduledAt: t.Optional(t.String({ format: 'date-time' })),
        deliveryAddress: t.Optional(t.String({ minLength: 1 })),
      }),
      params: t.Object({
        restaurantId: t.String(),
      }),
    },
  )
