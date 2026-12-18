import { useQuery } from '@tanstack/react-query'
import { addDays, formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Printer } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { getManagedRestaurant } from '@/api/get-managed-restaurant'
import { getOrderDetails } from '@/api/get-orders-details'
import { OrderReceipt } from '@/components/order-receipt'
import { OrderStatus } from '@/components/order-status'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import { OrderDetailsSkeleton } from './order-details-skeleton'

export interface OrderDetailsProps {
  open: boolean
  orderId: string
}

export function OrderDetails({ open, orderId }: OrderDetailsProps) {
  const { data: order } = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => getOrderDetails({ orderId }),
    enabled: open,
  })
  const { data: managedRestaurant } = useQuery({
    queryKey: ['managed-restaurant'],
    queryFn: getManagedRestaurant,
    enabled: open,
  })
  const [isPrintOpen, setIsPrintOpen] = useState(false)

  function generateRandomDate(targetDate: Date) {
    return addDays(targetDate, -Math.floor(Math.random() * 30))
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Pedido: {orderId}</DialogTitle>
        <DialogDescription>Detalhes do pedido</DialogDescription>
      </DialogHeader>

      {order ? (
        <div className="space-y-6">
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              disabled={!order}
              aria-label="Imprimir comanda"
              onClick={() => setIsPrintOpen(true)}
            >
              <Printer className="mr-2 h-4 w-4" />
              Imprimir comanda
            </Button>
          </div>
          <Table>
            <TableBody>
              <TableRow>
                <TableCell className="text-muted-foreground">Status</TableCell>
                <TableCell className="flex justify-end">
                  <OrderStatus status={order.status} />
                </TableCell>
              </TableRow>

              <TableRow>
                <TableCell className="text-muted-foreground">Cliente</TableCell>
                <TableCell className="flex justify-end">
                  {order.customer.name}
                </TableCell>
              </TableRow>

              <TableRow>
                <TableCell className="text-muted-foreground">
                  Telefone
                </TableCell>
                <TableCell className="flex justify-end">
                  {order.customer.phone ?? 'Não informado'}
                </TableCell>
              </TableRow>

              <TableRow>
                <TableCell className="text-muted-foreground">E-mail</TableCell>
                <TableCell className="flex justify-end">
                  {order.customer.email}
                </TableCell>
              </TableRow>

              <TableRow>
                <TableCell className="text-muted-foreground">
                  Realizado há
                </TableCell>
                <TableCell className="flex justify-end">
                  {formatDistanceToNow(
                    order.createdAt ?? generateRandomDate(new Date()),
                    {
                      locale: ptBR,
                      addSuffix: true,
                    },
                  )}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produto</TableHead>
                <TableHead className="text-right">Qtd.</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead className="text-right">Subtotal</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {order.orderItems.map((item) => {
                return (
                  <TableRow key={item.id}>
                    <TableCell>{item.product.name}</TableCell>
                    <TableCell className="text-right">
                      {item.quantity}
                    </TableCell>
                    <TableCell className="text-right">
                      {(item.priceInCents / 100).toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                    </TableCell>
                    <TableCell className="text-right">
                      {(
                        (item.priceInCents * item.quantity) /
                        100
                      ).toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>

            <TableFooter>
              <TableRow>
                <TableCell colSpan={3}>Total do pedido</TableCell>
                <TableCell className="text-right font-medium">
                  {(order.totalInCents / 100).toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      ) : (
        <OrderDetailsSkeleton />
      )}
      {order && managedRestaurant && (
        <Dialog open={isPrintOpen} onOpenChange={setIsPrintOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Pré-visualização da comanda</DialogTitle>
              <DialogDescription>Revise antes de imprimir.</DialogDescription>
            </DialogHeader>
            <OrderReceipt
              order={order}
              restaurantName={managedRestaurant.name}
            />
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  window.print()
                  toast.success('Enviado para impressão.')
                }}
              >
                Imprimir
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </DialogContent>
  )
}
