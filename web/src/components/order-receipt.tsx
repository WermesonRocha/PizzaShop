import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'

import type { GetOrderDetailsResponse } from '@/api/get-orders-details'

export interface OrderReceiptProps {
  order: GetOrderDetailsResponse
  restaurantName: string
  paperSize?: '80mm' | 'a4'
}

const STATUS_LABELS: Record<GetOrderDetailsResponse['status'], string> = {
  pending: 'Pendente',
  canceled: 'Cancelado',
  processing: 'Em preparo',
  delivering: 'Em entrega',
  delivered: 'Entregue',
}

export function OrderReceipt({
  order,
  restaurantName,
  paperSize = '80mm',
}: OrderReceiptProps) {
  const formattedDate = format(parseISO(order.createdAt), 'dd/MM/yyyy HH:mm', {
    locale: ptBR,
  })
  const formattedScheduledAt = order.scheduledAt
    ? format(parseISO(order.scheduledAt), "dd/MM/yyyy 'às' HH:mm", {
        locale: ptBR,
      })
    : null

  return (
    <div className={`print-receipt receipt-${paperSize} space-y-2 p-4`}>
      <div className="text-center">
        <h2 className="text-lg font-bold">{restaurantName}</h2>
        <p className="text-xs text-muted-foreground">{formattedDate}</p>
      </div>

      <div className="border-t border-dashed pt-2 text-sm">
        <p>
          <span className="font-medium">Cliente:</span> {order.customer.name}
        </p>
        <p>
          <span className="font-medium">Telefone:</span>{' '}
          {order.customer.phone ?? 'Não informado'}
        </p>
        <p>
          <span className="font-medium">Status:</span>{' '}
          {STATUS_LABELS[order.status]}
        </p>
        {formattedScheduledAt && (
          <p>
            <span className="font-medium">Agendado para:</span>{' '}
            {formattedScheduledAt}
          </p>
        )}
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b">
            <th className="text-left">Item</th>
            <th className="text-right">Qtd</th>
            <th className="text-right">Unit.</th>
            <th className="text-right">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.orderItems.map(
            (item: GetOrderDetailsResponse['orderItems'][number]) => (
              <tr key={item.id}>
                <td>{item.product.name}</td>
                <td className="text-right">{item.quantity}</td>
                <td className="text-right">
                  {(item.priceInCents / 100).toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </td>
                <td className="text-right">
                  {((item.priceInCents * item.quantity) / 100).toLocaleString(
                    'pt-BR',
                    {
                      style: 'currency',
                      currency: 'BRL',
                    },
                  )}
                </td>
              </tr>
            ),
          )}
        </tbody>
        <tfoot>
          <tr className="border-t font-medium">
            <td colSpan={3}>Total</td>
            <td className="text-right">
              {(order.totalInCents / 100).toLocaleString('pt-BR', {
                style: 'currency',
                currency: 'BRL',
              })}
            </td>
          </tr>
        </tfoot>
      </table>

      <div className="border-t border-dashed pt-2 text-center text-xs text-muted-foreground">
        <p>Pedido: {order.id}</p>
        <p>Obrigado!</p>
      </div>
    </div>
  )
}
