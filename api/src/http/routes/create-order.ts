import { db } from '@/db/connection'
import { orders, restaurantOpeningHours, restaurants } from '@/db/schema'
import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { orderItems } from '@/db/schema/order-items'
import { ForbiddenError } from './errors/forbidden-error'
import { NotFoundError } from './errors/not-found-error'
import { BadRequestError } from './errors/bad-request-error'
import { broadcast } from '../events'

export const createOrder = new Elysia().use(authentication).post(
  '/restaurants/:restaurantId/orders',
  async ({ params, body, getCurrentUser, set }) => {
    const { sub: customerId } = await getCurrentUser()
    const { restaurantId } = params
    const { items } = body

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

    const openingHours = await db.query.restaurantOpeningHours.findMany({
      where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
    })

    if (openingHours.length > 0) {
      if (restaurant.isManuallyClosed) {
        throw new BadRequestError('Restaurant is closed.', 'RESTAURANT_CLOSED')
      }
      const now = new Date()
      const day = openingHours.find((h) => h.dayOfWeek === now.getDay())
      if (day?.closed) {
        throw new BadRequestError('Restaurant is closed.', 'RESTAURANT_CLOSED')
      }
      if (day) {
        const [oh, om] = day.openTime.split(':').map(Number)
        const [ch, cm] = day.closeTime.split(':').map(Number)
        const nowMin = now.getHours() * 60 + now.getMinutes()
        const openMin = oh * 60 + om
        const closeMin = ch * 60 + cm
        if (nowMin < openMin || nowMin >= closeMin) {
          throw new BadRequestError('Restaurant is closed.', 'RESTAURANT_CLOSED')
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

    const orderProducts = items.map((item) => {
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

    const totalInCents = orderProducts.reduce((total, orderItem) => {
      return total + orderItem.subtotalInCents
    }, 0)

    const [order] = await db.transaction(async (tx) => {
      const [insertedOrder] = await tx
        .insert(orders)
        .values({
          totalInCents,
          customerId,
          restaurantId,
        })
        .returning({
          id: orders.id,
          createdAt: orders.createdAt,
        })

      await tx.insert(orderItems).values(
        orderProducts.map((orderProduct) => {
          return {
            orderId: insertedOrder.id,
            productId: orderProduct.productId,
            priceInCents: orderProduct.unitPriceInCents,
            quantity: orderProduct.quantity,
          }
        }),
      )

      return [insertedOrder]
    })

    set.status = 201

    broadcast(restaurantId, 'order.created', {
      orderId: order.id,
      status: 'pending',
      customerName: user.name,
      totalInCents,
      createdAt: order.createdAt,
    })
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
    }),
    params: t.Object({
      restaurantId: t.String(),
    }),
  },
)
