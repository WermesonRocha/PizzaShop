import { useQuery } from '@tanstack/react-query'
import { subDays } from 'date-fns'
import { Printer } from 'lucide-react'
import { useState } from 'react'
import { DateRange } from 'react-day-picker'

import { getOrders } from '@/api/get-orders'
import { getReportsSummary } from '@/api/get-reports-summary'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DateRangePicker } from '@/components/ui/date-range-picker'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadCsv, exportOrdersToCsv } from '@/lib/export-csv'
import { PopularProductsChart } from '@/pages/app/dashboard/popular-products-chart'
import { RevenueChart } from '@/pages/app/dashboard/revenue-chart'

function formatCurrency(value: number) {
  return (value / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

export function Reports() {
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: subDays(new Date(), 6),
    to: new Date(),
  })

  const fromIso = dateRange?.from?.toISOString()
  const toIso = dateRange?.to?.toISOString()

  const { data: summary, isLoading: isLoadingSummary } = useQuery({
    queryKey: ['reports', 'summary', fromIso, toIso],
    queryFn: () => getReportsSummary({ from: fromIso!, to: toIso! }),
    enabled: !!fromIso && !!toIso,
  })

  const { data: ordersData } = useQuery({
    queryKey: ['reports', 'orders', fromIso, toIso],
    queryFn: () =>
      getOrders({
        from: fromIso!,
        pageIndex: 0,
        perPage: 50,
        to: toIso!,
      }),
    enabled: !!fromIso && !!toIso,
  })

  function handleExportCsv() {
    if (!ordersData?.orders) return
    const csv = exportOrdersToCsv(ordersData.orders)
    const filename = `relatorio-${fromIso?.slice(0, 10)}-${toIso?.slice(0, 10)}.csv`
    downloadCsv(csv, filename)
  }

  function handlePrint() {
    window.print()
  }

  return (
    <div className="print-report flex flex-col gap-4">
      <div className="flex items-center justify-between print:hidden">
        <h1 className="text-3xl font-bold tracking-tight">Relatórios</h1>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={!ordersData?.orders?.length}
          >
            Exportar CSV
          </Button>
          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="mr-2 h-4 w-4" />
            Imprimir/PDF
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center print:hidden">
        <span className="text-sm font-medium">Período:</span>
        <DateRangePicker
          date={dateRange}
          onDateChange={(range) => setDateRange(range)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isLoadingSummary ? (
          <>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </>
        ) : (
          <>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Receita total
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">
                  {formatCurrency(summary?.receipt ?? 0)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Pedidos
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{summary?.orders ?? 0}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Ticket médio
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">
                  {formatCurrency(summary?.averageTicket ?? 0)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Cancelamentos
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">
                  {summary?.canceledOrders ?? 0}
                </p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-9">
        <RevenueChart
          dateRange={
            dateRange?.from && dateRange?.to
              ? { from: dateRange.from, to: dateRange.to }
              : undefined
          }
        />
        <PopularProductsChart
          dateRange={
            dateRange?.from && dateRange?.to
              ? { from: dateRange.from, to: dateRange.to }
              : undefined
          }
        />
      </div>
    </div>
  )
}
