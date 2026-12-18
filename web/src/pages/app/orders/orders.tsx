import { useQuery } from '@tanstack/react-query'
import { Helmet } from 'react-helmet-async'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'

import { getOrders, Order } from '@/api/get-orders'
import { Pagination } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { downloadCsv, exportOrdersToCsv } from '@/lib/export-csv'

import { OrderTableFilters } from './order-table-filters'
import { OrderTableRow } from './order-table-row'
import { OrderTableSkeleton } from './order-table-skeleton'

export function Orders() {
  const [searchParams, setSearchParams] = useSearchParams()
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

  const {
    data: result,
    isLoading: isLoadingOrders,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['orders', pageIndex, perPage, orderId, customerName, status],
    queryFn: () =>
      getOrders({
        pageIndex,
        perPage,
        orderId,
        customerName,
        status: status === 'all' ? null : (status as Order['status']),
      }),
  })

  const hasFilters = Boolean(orderId || customerName || status)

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
              <div className="overflow-hidden rounded-md border">
                <Table className="min-w-[960px]">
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
                      <TableHead className="w-[140px] px-2"></TableHead>
                      <TableHead className="w-[120px] px-2"></TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {isLoadingOrders && <OrderTableSkeleton />}

                    {!isLoadingOrders &&
                      result?.orders.map((order) => (
                        <OrderTableRow key={order.orderId} order={order} />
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
    </>
  )
}
