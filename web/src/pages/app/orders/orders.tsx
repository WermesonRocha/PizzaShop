import { useQuery } from '@tanstack/react-query'
import { format, isValid, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Fragment, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'

import { getOrders, Order } from '@/api/get-orders'
import { DeliveryTrackingDialog } from '@/components/delivery-tracking-dialog'
import { Pagination } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { downloadCsv, exportOrdersToCsv } from '@/lib/export-csv'

import { OrderTableFilters } from './order-table-filters'
import { OrderTableRow } from './order-table-row'
import { OrderTableSkeleton } from './order-table-skeleton'

interface OrderGroup {
  baseKey: string
  key: string
  label: string
  orders: Order[]
}

function groupOrders(orders: Order[]): OrderGroup[] {
  const groups: OrderGroup[] = []

  orders.forEach((order, index) => {
    const scheduledDate = order.scheduledAt ? parseISO(order.scheduledAt) : null
    let baseKey: string
    let label: string

    if (scheduledDate && isValid(scheduledDate)) {
      baseKey = `scheduled-${format(scheduledDate, 'yyyy-MM-dd-HH-mm')}`
      label = `Agendados para ${format(scheduledDate, "dd/MM/yyyy 'às' HH:mm", {
        locale: ptBR,
      })}`
    } else if (order.scheduledAt) {
      baseKey = 'scheduled-invalid'
      label = 'Agendados'
    } else {
      const createdDate = parseISO(order.createdAt)
      if (isValid(createdDate)) {
        baseKey = `immediate-${format(createdDate, 'yyyy-MM-dd')}`
        label = `Pedidos imediatos — ${format(createdDate, 'dd/MM/yyyy', {
          locale: ptBR,
        })}`
      } else {
        baseKey = 'immediate-invalid'
        label = 'Pedidos imediatos'
      }
    }

    const lastGroup = groups[groups.length - 1]
    if (lastGroup && lastGroup.baseKey === baseKey) {
      lastGroup.orders.push(order)
    } else {
      groups.push({
        baseKey,
        key: `${baseKey}-${index}`,
        label,
        orders: [order],
      })
    }
  })

  return groups
}

export function Orders() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null)
  const pageIndex = z.coerce
    .number()
    .transform((page) => page - 1)
    .parse(searchParams.get('page') ?? '1')

  const perPage = z.coerce
    .number()
    .pipe(z.union([z.literal(10), z.literal(20), z.literal(50)]))
    .catch(10)
    .parse(searchParams.get('perPage') ?? '10')

  const orderId = searchParams.get('orderId')
  const customerName = searchParams.get('customerName')
  const status = searchParams.get('status')
  const scheduledParam = searchParams.get('scheduled')
  const scheduled =
    scheduledParam === 'scheduled' || scheduledParam === 'immediate'
      ? scheduledParam
      : null

  const {
    data: result,
    isLoading: isLoadingOrders,
    isError,
    refetch,
  } = useQuery({
    queryKey: [
      'orders',
      pageIndex,
      perPage,
      orderId,
      customerName,
      status,
      scheduled,
    ],
    queryFn: () =>
      getOrders({
        pageIndex,
        perPage,
        orderId,
        customerName,
        scheduled,
        status: status === 'all' ? null : (status as Order['status']),
      }),
  })

  const hasFilters = Boolean(
    orderId || customerName || (status && status !== 'all') || scheduled,
  )
  const orderGroups = groupOrders(result?.orders ?? [])

  function handlePaginate(pageIndex: number) {
    setSearchParams((state) => {
      state.set('page', (pageIndex + 1).toString())
      return state
    })
  }

  function handleClearFilters() {
    setSearchParams((state) => {
      state.delete('orderId')
      state.delete('customerName')
      state.delete('status')
      state.delete('scheduled')
      state.set('page', '1')
      return state
    })
  }
  return (
    <>
      <Helmet title="Pedidos" />
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Pedidos</h1>

        <div className="space-y-2.5">
          <OrderTableFilters />

          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              disabled={
                isLoadingOrders || !result || result.orders.length === 0
              }
              onClick={() => {
                if (!result) return
                const csv = exportOrdersToCsv(result.orders)
                downloadCsv(csv, 'pedidos.csv')
              }}
            >
              Exportar CSV
            </Button>
          </div>

          {isError ? (
            <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
              <p className="text-sm text-muted-foreground">
                Não foi possível carregar os pedidos.
              </p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                Tentar novamente
              </Button>
            </div>
          ) : !isLoadingOrders && result && result.orders.length === 0 ? (
            <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
              <p className="text-sm text-muted-foreground">
                Nenhum pedido encontrado.
              </p>
              {hasFilters && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleClearFilters}
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Agrupamento visual dos pedidos desta página por data/horário. A
                paginação continua sendo por pedido, não por grupo.
              </p>

              <div className="overflow-hidden rounded-md border">
                <Table className="min-w-[1040px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[64px]"></TableHead>
                      <TableHead className="w-[140px] whitespace-nowrap">
                        Identificador
                      </TableHead>
                      <TableHead className="w-[180px] whitespace-nowrap">
                        Realizado há
                      </TableHead>
                      <TableHead className="w-[140px] whitespace-nowrap">
                        Status
                      </TableHead>
                      <TableHead className="whitespace-nowrap">
                        Cliente
                      </TableHead>
                      <TableHead className="w-[160px] whitespace-nowrap">
                        Total do pedido
                      </TableHead>
                      <TableHead className="w-[220px] px-2"></TableHead>
                      <TableHead className="w-[120px] px-2"></TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {isLoadingOrders && <OrderTableSkeleton />}

                    {!isLoadingOrders &&
                      orderGroups.map((group) => (
                        <Fragment key={group.key}>
                          <TableRow className="bg-muted/50 hover:bg-muted/50">
                            <TableCell
                              colSpan={8}
                              className="py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span>{group.label}</span>
                                <span className="font-normal normal-case">
                                  {group.orders.length}{' '}
                                  {group.orders.length === 1
                                    ? 'pedido'
                                    : 'pedidos'}
                                </span>
                              </div>
                            </TableCell>
                          </TableRow>
                          {group.orders.map((order) => (
                            <OrderTableRow
                              key={order.orderId}
                              order={order}
                              onTrackOrder={setTrackingOrderId}
                            />
                          ))}
                        </Fragment>
                      ))}
                  </TableBody>
                </Table>
              </div>

              <p className="text-xs text-muted-foreground lg:hidden">
                Deslize horizontalmente para ver todas as colunas.
              </p>
            </>
          )}

          {result && !isError && (
            <div className="flex items-center gap-2">
              <label
                className="text-sm text-muted-foreground"
                htmlFor="perPage"
              >
                Itens por página
              </label>
              <select
                id="perPage"
                className="h-8 rounded-md border bg-background px-2 text-sm"
                value={perPage}
                onChange={(e) => {
                  setSearchParams((state) => {
                    state.set('perPage', e.target.value)
                    state.set('page', '1')
                    return state
                  })
                }}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          )}

          {result && !isError && (
            <Pagination
              onPageChange={handlePaginate}
              pageIndex={pageIndex}
              perPage={result.meta.perPage}
              totalCount={result.meta.totalCount}
            />
          )}
        </div>
      </div>

      {trackingOrderId && (
        <DeliveryTrackingDialog
          open
          orderId={trackingOrderId}
          onOpenChange={(isOpen) => {
            if (!isOpen) setTrackingOrderId(null)
          }}
        />
      )}
    </>
  )
}
