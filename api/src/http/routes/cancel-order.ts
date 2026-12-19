import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { orders } from '@/db/schema'
import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import { broadcast } from '../events'
import { requireRole } from '../authorization'
import { BadRequestError } from './errors/bad-request-error'
import { NotFoundError } from './errors/not-found-error'
import { NotAManagerError } from './errors/not-a-manager-error'

export const cancelOrder = new Elysia().use(authentication).patch(
  '/orders/:id/cancel',
  async ({ getCurrentUser, set, params }) => {
    const { id: orderId } = params
    const { sub: userId, role, restaurantId } = await getCurrentUser()
    requireRole(role, 'admin', 'manager', 'customer')

    const isStaff = role === 'admin' || role === 'manager'

    if (isStaff && !restaurantId) {
      throw new NotAManagerError()
    }

    const order = await db.query.orders.findFirst({
      where(fields, { eq, and }) {
        if (isStaff) {
          return and(
            eq(fields.id, orderId),
            eq(fields.restaurantId, restaurantId as string),
          )
        }

        return and(eq(fields.id, orderId), eq(fields.customerId, userId))
      },
    })

    if (!order) {
      throw new NotFoundError('Order not found.')
    }

    if (isStaff) {
      if (!['pending', 'processing'].includes(order.status)) {
        throw new BadRequestError(
          'O pedido não pode ser cancelado depois de ser enviado.',
          'STATUS_NOT_VALID',
        )
      }
    } else if (order.status !== 'pending' || order.scheduledAt === null) {
      throw new BadRequestError(
        'Apenas pedidos agendados e pendentes podem ser cancelados pelo cliente.',
        'STATUS_NOT_VALID',
      )
    }

    const updatedOrders = await db
      .update(orders)
      .set({
        status: 'canceled',
      })
      .where(
        and(
          eq(orders.id, orderId),
          isStaff
            ? eq(orders.restaurantId, restaurantId as string)
            : eq(orders.customerId, userId),
          isStaff
            ? inArray(orders.status, ['pending', 'processing'])
            : and(eq(orders.status, 'pending'), isNotNull(orders.scheduledAt)),
        ),
      )
      .returning({ id: orders.id })

    if (updatedOrders.length === 0) {
      throw new BadRequestError(
        'O pedido não pode ser cancelado depois de ser enviado.',
        'STATUS_NOT_VALID',
      )
    }

    set.status = 204

    broadcast(order.restaurantId, 'order.updated', {
      orderId,
      status: 'canceled',
    })
  },
  {
    params: t.Object({
      id: t.String(),
    }),
  },
)
