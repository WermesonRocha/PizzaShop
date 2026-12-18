import { db } from '@/db/connection'
import { orders, users, restaurants, products } from '@/db/schema'
import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { orderItems } from '@/db/schema/order-items'
import { ForbiddenError } from './errors/forbidden-error'
import { NotFoundError } from './errors/not-found-error'
import { BadRequestError } from './errors/bad-request-error'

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
      const product = productsFound.find((product) => product.id === item.productId)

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

    await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          totalInCents,
          customerId,
          restaurantId,
        })
        .returning({
          id: orders.id,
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
    })

    set.status = 201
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
