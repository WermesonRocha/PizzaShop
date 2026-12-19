import { useQuery } from '@tanstack/react-query'
import { subDays } from 'date-fns'
import { Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DateRange } from 'react-day-picker'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'
import colors from 'tailwindcss/colors'

import { getDailyRevenueInPeriod } from '@/api/get-daily-revenue-in-period'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { DateRangePicker } from '@/components/ui/date-range-picker'
import { Label } from '@/components/ui/label'

interface RevenueChartProps {
  dateRange?: { from: Date; to: Date }
  onDateRangeChange?: (range: { from: Date; to: Date } | undefined) => void
}

export function RevenueChart({
  dateRange: propDateRange,
  onDateRangeChange,
}: RevenueChartProps) {
  const [internalDateRange, setInternalDateRange] = useState<
    DateRange | undefined
  >({
    from: subDays(new Date(), 7),
    to: new Date(),
  })
  const dateRange = propDateRange ?? internalDateRange
  const setDateRange = onDateRangeChange
    ? (range: DateRange | undefined) => {
        if (range?.from && range?.to) {
          onDateRangeChange({ from: range.from, to: range.to })
        }
      }
    : setInternalDateRange
  const {
    data: dailyRevenueInPeriod,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: [
      'metrics',
      'daily-revenue-in-period',
      dateRange?.from?.toISOString(),
      dateRange?.to?.toISOString(),
    ],
    queryFn: () =>
      getDailyRevenueInPeriod({
        from: dateRange?.from,
        to: dateRange?.to,
      }),
    enabled: !!dateRange?.from && !!dateRange?.to,
  })
  const chartData = useMemo(() => {
    return dailyRevenueInPeriod?.map((chartItem) => {
      return { date: chartItem.date, receipt: chartItem.receipt / 100 }
    })
  }, [dailyRevenueInPeriod])

  return (
    <Card className="min-w-0 lg:col-span-6">
      <CardHeader className="flex-col gap-4 space-y-0 pb-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="text-base font-medium">
            Receita no período
          </CardTitle>
          <CardDescription>Receita diária no período</CardDescription>
        </div>

        {!propDateRange && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
            <Label className="shrink-0">Período</Label>
            <DateRangePicker date={dateRange} onDateChange={setDateRange} />
          </div>
        )}
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="flex h-[240px] w-full items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div className="flex h-[240px] w-full flex-col items-center justify-center gap-2">
            <p className="text-sm text-muted-foreground">
              Não foi possível carregar a receita do período.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="text-xs font-medium text-primary underline underline-offset-4"
            >
              Tentar novamente
            </button>
          </div>
        ) : chartData && chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData} style={{ fontSize: 12 }}>
              <XAxis dataKey="date" tickLine={false} axisLine={false} dy={16} />

              <YAxis
                stroke="#888"
                axisLine={false}
                tickLine={false}
                width={80}
                tickFormatter={(value: number) =>
                  value.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })
                }
              />

              <CartesianGrid vertical={false} className="stroke-muted" />

              <Line
                type="linear"
                strokeWidth={2}
                dataKey="receipt"
                stroke={colors.violet['500']}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-[240px] w-full items-center justify-center">
            <p className="text-sm text-muted-foreground">
              Não há receita no período buscado!
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
