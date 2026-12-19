import { zodResolver } from '@hookform/resolvers/zod'
import { Search, X } from 'lucide-react'
import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export interface OrderTableFiltersProps {}

const orderFilterSchema = z.object({
  orderId: z.string().optional(),
  customerName: z.string().optional(),
  status: z.string().optional(),
  scheduled: z.string().optional(),
})

type OrderFiltersSchema = z.infer<typeof orderFilterSchema>

export function OrderTableFilters() {
  const [searchParams, setSearchParams] = useSearchParams()

  const orderId = searchParams.get('orderId')
  const customerName = searchParams.get('customerName')
  const status = searchParams.get('status')
  const scheduledParam = searchParams.get('scheduled')
  const scheduled =
    scheduledParam === 'scheduled' || scheduledParam === 'immediate'
      ? scheduledParam
      : 'all'
  const perPage = searchParams.get('perPage')

  // Restore from localStorage on initial mount if URL has no filters
  useEffect(() => {
    const hasUrlFilters = Boolean(
      orderId || customerName || status || scheduledParam || perPage,
    )
    if (hasUrlFilters) return
    try {
      const raw = localStorage.getItem('pizzashop:orders:filters:v1')
      if (!raw) return
      const saved = JSON.parse(raw) as Record<string, string>
      setSearchParams((state) => {
        if (saved.customerName) state.set('customerName', saved.customerName)
        if (saved.orderId) state.set('orderId', saved.orderId)
        if (saved.status) state.set('status', saved.status)
        if (saved.scheduled && saved.scheduled !== 'all') {
          state.set('scheduled', saved.scheduled)
        }
        if (saved.perPage) state.set('perPage', saved.perPage)
        state.set('page', '1')
        return state
      })
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { register, handleSubmit, control, reset } =
    useForm<OrderFiltersSchema>({
      resolver: zodResolver(orderFilterSchema),
      defaultValues: {
        customerName: customerName ?? '',
        orderId: orderId ?? '',
        status: status ?? 'all',
        scheduled,
      },
    })

  useEffect(() => {
    reset({
      customerName: customerName ?? '',
      orderId: orderId ?? '',
      status: status ?? 'all',
      scheduled,
    })
  }, [customerName, orderId, status, scheduled, reset])

  function handleFilter({
    customerName,
    orderId,
    status,
    scheduled,
  }: OrderFiltersSchema) {
    const scheduledValue = scheduled ?? 'all'

    try {
      localStorage.setItem(
        'pizzashop:orders:filters:v1',
        JSON.stringify({
          customerName,
          orderId,
          status,
          scheduled: scheduledValue,
        }),
      )
    } catch {
      // ignore
    }

    setSearchParams((state) => {
      if (customerName) {
        state.set('customerName', customerName)
      } else state.delete('customerName')

      if (orderId) {
        state.set('orderId', orderId)
      } else state.delete('orderId')

      if (status) {
        state.set('status', status)
      } else state.delete('status')

      if (scheduledValue && scheduledValue !== 'all') {
        state.set('scheduled', scheduledValue)
      } else {
        state.delete('scheduled')
      }

      state.set('page', '1')

      return state
    })
  }

  function handleClearFilters() {
    try {
      localStorage.removeItem('pizzashop:orders:filters:v1')
    } catch {
      // ignore
    }

    setSearchParams((state) => {
      state.delete('customerName')
      state.delete('orderId')
      state.delete('status')
      state.delete('scheduled')

      state.set('page', '1')

      return state
    })
    reset({ customerName: '', orderId: '', status: 'all', scheduled: 'all' })
  }

  return (
    <form
      onSubmit={handleSubmit(handleFilter)}
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-sm font-semibold">Filtros:</span>
      <Input
        aria-label="ID do pedido"
        placeholder="ID do pedido"
        className="h-8 w-full sm:w-[140px] lg:w-auto"
        {...register('orderId')}
      />
      <Input
        aria-label="Nome do cliente"
        placeholder="Nome do cliente"
        className="h-8 w-full sm:w-[200px] lg:w-[320px]"
        {...register('customerName')}
      />
      {/* Como não é um input HTML nativo, a forma de registrar no form deve ser diferente  */}
      <Controller
        name="status"
        control={control}
        render={({ field: { name, onChange, value, disabled } }) => (
          <Select
            defaultValue="all"
            name={name}
            onValueChange={onChange}
            value={value}
            disabled={disabled}
          >
            <SelectTrigger
              aria-label="Status do pedido"
              className="h-8 w-full sm:w-[140px] lg:w-[180px]"
            >
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">Todos status</SelectItem>
              <SelectItem value="pending">Pendente</SelectItem>
              <SelectItem value="canceled">Cancelado</SelectItem>
              <SelectItem value="processing">Em preparo</SelectItem>
              <SelectItem value="delivering">Em entrega</SelectItem>
              <SelectItem value="delivered">Entregue</SelectItem>
            </SelectContent>
          </Select>
        )}
      />

      <Controller
        name="scheduled"
        control={control}
        render={({ field: { name, onChange, value, disabled } }) => (
          <Select
            defaultValue="all"
            name={name}
            onValueChange={onChange}
            value={value ?? 'all'}
            disabled={disabled}
          >
            <SelectTrigger
              aria-label="Filtro de agendamento"
              className="h-8 w-full sm:w-[140px]"
            >
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="scheduled">Agendados</SelectItem>
              <SelectItem value="immediate">Imediatos</SelectItem>
            </SelectContent>
          </Select>
        )}
      />

      <Button
        type="submit"
        variant="secondary"
        size="xs"
        aria-label="Filtrar resultados"
      >
        <Search className="h-4 w-4 sm:mr-2" />
        <span className="hidden sm:inline">Filtrar resultados</span>
      </Button>

      <Button
        type="button"
        onClick={handleClearFilters}
        variant="outline"
        size="xs"
        aria-label="Remover filtros"
      >
        <X className="h-4 w-4 sm:mr-2" />
        <span className="hidden sm:inline">Remover filtros</span>
      </Button>
    </form>
  )
}
