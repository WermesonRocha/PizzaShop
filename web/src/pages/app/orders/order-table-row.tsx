import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addDays,
  format,
  formatDistanceToNow,
  isValid,
  parseISO,
} from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ArrowRight, MapPin, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { approveOrder } from '@/api/approve-order'
import { cancelOrder } from '@/api/cancel-order'
import { deliverOrder } from '@/api/deliver-order'
import { dispatchOrder } from '@/api/dispatch-order'
import { getManagedRestaurant } from '@/api/get-managed-restaurant'
import { GetOrdersResponse, Order } from '@/api/get-orders'
import { getOrderDetails } from '@/api/get-orders-details'
import { OrderReceipt } from '@/components/order-receipt'
import { OrderStatus } from '@/components/order-status'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { TableCell, TableRow } from '@/components/ui/table'

import { OrderDetails } from './order-details'

export interface OrderTableRowProps {
  order: Order
  onTrackOrder?: (orderId: string) => void
}

function formatScheduledAt(value: string) {
  const date = parseISO(value)
  if (!isValid(date)) return value
  return format(date, 'dd/MM HH:mm', { locale: ptBR })
}

export function OrderTableRow({ order, onTrackOrder }: OrderTableRowProps) {
  const [isDetailsOpen, setIsDetailsOpen] = useState(false)
  const [printData, setPrintData] = useState<{
    order: Awaited<ReturnType<typeof getOrderDetails>>
    restaurant: Awaited<ReturnType<typeof getManagedRestaurant>>
  } | null>(null)
  const queryClient = useQueryClient()
  const { data: managedRestaurant } = useQuery({
    queryKey: ['managed-restaurant'],
    queryFn: getManagedRestaurant,
    staleTime: Infinity,
  })
  const autoPrint = managedRestaurant?.autoPrintOnApprove ?? false

  useEffect(() => {
    if (printData) {
      window.print()
      setPrintData(null)
    }
  }, [printData])

  function generateRandomDate(targetDate: Date) {
    return addDays(targetDate, -Math.floor(Math.random() * 30))
  }

  function updateOrdersStatusOnCache(orderId: string, status: OrderStatus) {
    const ordersListCache = queryClient.getQueriesData<GetOrdersResponse>({
      queryKey: ['orders'],
    })
    ordersListCache.forEach(([cacheKey, cacheData]) => {
      if (!cacheData) return
      queryClient.setQueryData<GetOrdersResponse>(cacheKey, {
        ...cacheData,
        orders: cacheData.orders.map((order) =>
          order.orderId === orderId ? { ...order, status } : order,
        ),
      })
    })
  }

  const { mutateAsync: approveOrderFn, isPending: isApprovingOrder } =
    useMutation({
      mutationFn: approveOrder,
      async onSuccess(_, { orderId }) {
        updateOrdersStatusOnCache(orderId, 'processing')
        if (autoPrint && !order.scheduledAt) {
          try {
            const [details, restaurant] = await Promise.all([
              getOrderDetails({ orderId }),
              getManagedRestaurant(),
            ])
            setPrintData({ order: details, restaurant })
          } catch {
            // ignore
          }
        }
      },
    })

  const { mutateAsync: cancelOrderFn, isPending: isCancelingOrder } =
    useMutation({
      mutationFn: cancelOrder,
      async onSuccess(_, { orderId }) {
        updateOrdersStatusOnCache(orderId, 'canceled')
      },
    })

  const { mutateAsync: dispatchOrderFn, isPending: isDispatchingOrder } =
    useMutation({
      mutationFn: dispatchOrder,
      async onSuccess(_, { orderId }) {
        updateOrdersStatusOnCache(orderId, 'delivering')
      },
    })

  const { mutateAsync: deliverOrderFn, isPending: isDeliveringOrder } =
    useMutation({
      mutationFn: deliverOrder,
      async onSuccess(_, { orderId }) {
        updateOrdersStatusOnCache(orderId, 'delivered')
      },
    })

  return (
    <>
      <TableRow>
        <TableCell>
          <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="xs">
                <Search className="h-3 w-3" />
                <span className="sr-only">Detalhes do pedido</span>
              </Button>
            </DialogTrigger>

            <OrderDetails open={isDetailsOpen} orderId={order.orderId} />
          </Dialog>
        </TableCell>
        <TableCell className="font-mono text-xs font-medium">
          {order.orderId}
        </TableCell>
        <TableCell className="text-muted-foreground">
          <div className="flex flex-col gap-1">
            <span>
              {formatDistanceToNow(
                order.createdAt ?? generateRandomDate(new Date()),
                {
                  locale: ptBR,
                  addSuffix: true,
                },
              )}
            </span>
            {order.scheduledAt && (
              <span className="flex flex-wrap items-center gap-1 text-xs">
                <span className="inline-flex w-fit items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Agendado
                </span>
                <span className="whitespace-nowrap font-medium text-foreground">
                  {formatScheduledAt(order.scheduledAt)}
                </span>
              </span>
            )}
          </div>
        </TableCell>
        <TableCell>
          <OrderStatus status={order.status} />
        </TableCell>
        <TableCell className="font-medium">{order.customerName}</TableCell>
        <TableCell className="font-medium">
          {order.total.toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL',
          })}
        </TableCell>
        <TableCell className="px-2">
          {order.status === 'pending' && (
            <Button
              disabled={isApprovingOrder}
              onClick={() => approveOrderFn({ orderId: order.orderId })}
              variant="outline"
              size="xs"
              className="border-emerald-500/60 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-400"
            >
              <ArrowRight className="mr-1 h-3 w-3" />
              Aprovar
            </Button>
          )}

          {order.status === 'processing' && (
            <Button
              disabled={isDispatchingOrder}
              onClick={() => dispatchOrderFn({ orderId: order.orderId })}
              variant="outline"
              size="xs"
              className="border-emerald-500/60 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-400"
            >
              <ArrowRight className="mr-1 h-3 w-3" />
              Em entrega
            </Button>
          )}

          {order.status === 'delivering' && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => onTrackOrder?.(order.orderId)}
                variant="outline"
                size="xs"
              >
                <MapPin className="mr-1 h-3 w-3" />
                Rastrear
              </Button>
              <Button
                disabled={isDeliveringOrder}
                onClick={() => deliverOrderFn({ orderId: order.orderId })}
                variant="outline"
                size="xs"
                className="border-emerald-500/60 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-400"
              >
                <ArrowRight className="mr-1 h-3 w-3" />
                Entregue
              </Button>
            </div>
          )}
        </TableCell>
        <TableCell className="px-2">
          <Button
            disabled={
              !['pending', 'processing'].includes(order.status) ||
              isCancelingOrder
            }
            onClick={() => cancelOrderFn({ orderId: order.orderId })}
            variant="destructive"
            size="xs"
          >
            <X className="mr-1 h-3 w-3" />
            Cancelar
          </Button>
        </TableCell>
      </TableRow>
      {printData && (
        <Dialog open onOpenChange={() => setPrintData(null)}>
          <DialogContent>
            <OrderReceipt
              order={printData.order}
              restaurantName={printData.restaurant.name}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
