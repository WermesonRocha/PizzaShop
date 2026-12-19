import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getManagedRestaurant } from '@/api/get-managed-restaurant'
import { getOrders, type Order } from '@/api/get-orders'
import { getOrderDetails } from '@/api/get-orders-details'
import { getSchedulingAvailability } from '@/api/get-scheduling-availability'
import { updateProfile } from '@/api/update-profile'
import { updateSchedulingSettings } from '@/api/update-scheduling-settings'
import { updateTrackingSettings } from '@/api/update-tracking-settings'
import { StoreProfileDialog } from '@/components/store-profile-dialog'
import { Dialog } from '@/components/ui/dialog'

import { Orders } from './orders'

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}))

vi.mock('@/api/get-orders', () => ({
  getOrders: vi.fn(),
}))

vi.mock('@/api/get-orders-details', () => ({
  getOrderDetails: vi.fn(),
}))

vi.mock('@/api/get-managed-restaurant', () => ({
  getManagedRestaurant: vi.fn(),
}))

vi.mock('@/api/update-profile', () => ({
  updateProfile: vi.fn(),
}))

vi.mock('@/api/update-scheduling-settings', () => ({
  updateSchedulingSettings: vi.fn(),
}))

vi.mock('@/api/update-tracking-settings', () => ({
  updateTrackingSettings: vi.fn(),
}))

vi.mock('@/api/get-scheduling-availability', () => ({
  getSchedulingAvailability: vi.fn(),
}))

const managedRestaurant = {
  autoPrintOnApprove: false,
  createdAt: null,
  description: 'Pizzaria Teste',
  id: 'restaurant-1',
  managerId: 'manager-1',
  name: 'Pizzaria Teste',
  schedulingCapacityPerWindow: 5,
  schedulingEnabled: false,
  trackingEnabled: false,
  updatedAt: null,
}

const scheduledOrder: Order = {
  orderId: 'order-scheduled-1',
  createdAt: '2026-12-19T19:00:00-03:00',
  scheduledAt: '2026-12-19T19:30:00-03:00',
  status: 'pending',
  customerName: 'Maria Agendada',
  total: 5500,
}

const immediateOrder: Order = {
  orderId: 'order-immediate-1',
  createdAt: '2026-12-19T18:45:00-03:00',
  scheduledAt: null,
  status: 'delivered',
  customerName: 'João Imediato',
  total: 3200,
}

function ordersResponse(orders: Order[]) {
  return {
    orders,
    meta: {
      pageIndex: 0,
      perPage: 10,
      totalCount: orders.length,
    },
  }
}

function renderOrders(initialEntries = ['/orders']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <Orders />
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>,
  )
}

function renderStoreProfile() {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <Dialog open>
        <StoreProfileDialog />
      </Dialog>
    </QueryClientProvider>,
  )
}

function formatScheduledBadge(value: string) {
  return format(parseISO(value), 'dd/MM HH:mm', { locale: ptBR })
}

function formatScheduledGroupLabel(value: string) {
  return `Agendados para ${format(parseISO(value), "dd/MM/yyyy 'às' HH:mm", {
    locale: ptBR,
  })}`
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()

  vi.mocked(getOrders).mockResolvedValue(
    ordersResponse([scheduledOrder, immediateOrder]),
  )
  vi.mocked(getOrderDetails).mockResolvedValue({
    id: scheduledOrder.orderId,
    createdAt: scheduledOrder.createdAt,
    scheduledAt: scheduledOrder.scheduledAt,
    status: scheduledOrder.status,
    totalInCents: scheduledOrder.total,
    customer: {
      email: 'maria@example.com',
      name: scheduledOrder.customerName,
      phone: '11999999999',
    },
    orderItems: [
      {
        id: 'item-1',
        priceInCents: scheduledOrder.total,
        product: { name: 'Pizza Calabresa' },
        quantity: 1,
      },
    ],
  })
  vi.mocked(getManagedRestaurant).mockResolvedValue(managedRestaurant)
  vi.mocked(updateProfile).mockResolvedValue(undefined)
  vi.mocked(updateSchedulingSettings).mockResolvedValue(undefined)
  vi.mocked(updateTrackingSettings).mockResolvedValue(undefined)
  vi.mocked(getSchedulingAvailability).mockResolvedValue({
    enabled: true,
    windows: [],
  })
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('Orders scheduling', () => {
  it('shows scheduled badge and formatted time only for scheduled orders', async () => {
    renderOrders()

    expect(await screen.findByText('Maria Agendada')).toBeInTheDocument()
    expect(screen.getByText('João Imediato')).toBeInTheDocument()

    expect(screen.getAllByText('Agendado')).toHaveLength(1)

    const scheduledAt = scheduledOrder.scheduledAt
    expect(scheduledAt).not.toBeNull()
    expect(
      screen.getByText(formatScheduledBadge(scheduledAt!)),
    ).toBeInTheDocument()
  })

  it('shows scheduling info in order details', async () => {
    vi.mocked(getOrders).mockResolvedValue(ordersResponse([scheduledOrder]))
    renderOrders()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Detalhes do pedido' }),
    )

    expect(await screen.findByText('Agendamento')).toBeInTheDocument()
    expect(await screen.findByText('Pizza Calabresa')).toBeInTheDocument()

    const scheduledAt = scheduledOrder.scheduledAt!
    expect(screen.getAllByText('Agendado')).toHaveLength(2)
    expect(
      screen.getByText(
        format(parseISO(scheduledAt), "dd/MM/yyyy 'às' HH:mm", {
          locale: ptBR,
        }),
      ),
    ).toBeInTheDocument()
  })

  it('reads the scheduled filter from the URL and sends it to getOrders', async () => {
    renderOrders(['/orders?scheduled=scheduled'])

    expect(await screen.findByText('Maria Agendada')).toBeInTheDocument()

    expect(vi.mocked(getOrders)).toHaveBeenCalledWith(
      expect.objectContaining({
        pageIndex: 0,
        perPage: 10,
        scheduled: 'scheduled',
        status: null,
      }),
    )
  })

  it('applies the scheduled filter from the filter form', async () => {
    renderOrders()

    expect(await screen.findByText('Maria Agendada')).toBeInTheDocument()
    vi.mocked(getOrders).mockClear()

    const trigger = screen.getByLabelText('Filtro de agendamento')
    fireEvent.pointerDown(trigger, {
      button: 0,
      ctrlKey: false,
      pointerType: 'mouse',
    })

    const option = await screen.findByRole('option', { name: 'Agendados' })
    fireEvent.keyDown(option, { key: 'Enter' })

    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar resultados' }))

    await waitFor(() => {
      expect(vi.mocked(getOrders)).toHaveBeenCalledWith(
        expect.objectContaining({ scheduled: 'scheduled' }),
      )
    })
  })

  it('groups scheduled orders by exact scheduled time and immediate orders by date', async () => {
    const firstScheduled = {
      ...scheduledOrder,
      orderId: 'order-scheduled-1',
      customerName: 'Maria Agendada',
      scheduledAt: '2026-12-19T15:10:00-03:00',
    }
    const secondScheduled = {
      ...scheduledOrder,
      orderId: 'order-scheduled-2',
      customerName: 'Ana Agendada',
      scheduledAt: '2026-12-19T15:10:00-03:00',
    }
    const otherMinuteScheduled = {
      ...scheduledOrder,
      orderId: 'order-scheduled-3',
      customerName: 'Carlos Outro Minuto',
      scheduledAt: '2026-12-19T15:40:00-03:00',
    }
    const firstImmediate = {
      ...immediateOrder,
      orderId: 'order-immediate-1',
      customerName: 'João Imediato',
      createdAt: '2026-12-19T12:00:00-03:00',
    }
    const secondImmediate = {
      ...immediateOrder,
      orderId: 'order-immediate-2',
      customerName: 'Beatriz Imediata',
      createdAt: '2026-12-19T12:30:00-03:00',
    }

    vi.mocked(getOrders).mockResolvedValue(
      ordersResponse([
        firstScheduled,
        secondScheduled,
        otherMinuteScheduled,
        firstImmediate,
        secondImmediate,
      ]),
    )

    renderOrders()

    expect(await screen.findByText('Maria Agendada')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Agrupamento visual dos pedidos desta página por data/horário. A paginação continua sendo por pedido, não por grupo.',
      ),
    ).toBeInTheDocument()

    const firstGroupLabel = screen.getByText(
      formatScheduledGroupLabel(firstScheduled.scheduledAt),
    )
    const firstGroupRow = firstGroupLabel.closest('tr')
    expect(firstGroupRow).not.toBeNull()
    expect(within(firstGroupRow!).getByText('2 pedidos')).toBeInTheDocument()

    const otherGroupRow = screen
      .getByText(formatScheduledGroupLabel(otherMinuteScheduled.scheduledAt))
      .closest('tr')
    expect(otherGroupRow).not.toBeNull()
    expect(within(otherGroupRow!).getByText('1 pedido')).toBeInTheDocument()

    const immediateLabel = `Pedidos imediatos — ${format(
      parseISO(firstImmediate.createdAt),
      'dd/MM/yyyy',
      { locale: ptBR },
    )}`
    const immediateRow = screen.getByText(immediateLabel).closest('tr')
    expect(immediateRow).not.toBeNull()
    expect(within(immediateRow!).getByText('2 pedidos')).toBeInTheDocument()
    expect(screen.getByText('Beatriz Imediata')).toBeInTheDocument()
  })

  it('shows an error state and retries loading orders', async () => {
    vi.mocked(getOrders).mockRejectedValueOnce(new Error('Falha ao carregar'))

    renderOrders()

    expect(
      await screen.findByText('Não foi possível carregar os pedidos.'),
    ).toBeInTheDocument()

    vi.mocked(getOrders).mockResolvedValue(ordersResponse([scheduledOrder]))
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('Maria Agendada')).toBeInTheDocument()
  })
})

describe('StoreProfileDialog scheduling settings', () => {
  it('updates scheduling toggle and capacity per window', async () => {
    vi.mocked(getManagedRestaurant).mockResolvedValue({
      ...managedRestaurant,
      schedulingCapacityPerWindow: 7,
      schedulingEnabled: true,
    })

    renderStoreProfile()

    const toggle = await screen.findByLabelText('Ativar agendamento')
    const capacity = screen.getByLabelText('Capacidade por janela')

    await waitFor(() => {
      expect(toggle).toBeChecked()
      expect(capacity).toHaveValue(7)
    })

    fireEvent.click(toggle)
    fireEvent.change(capacity, { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => {
      expect(updateSchedulingSettings).toHaveBeenCalledWith({
        capacityPerWindow: 9,
        enabled: false,
      })
    })

    expect(updateProfile).toHaveBeenCalledWith({
      autoPrintOnApprove: false,
      description: 'Pizzaria Teste',
      name: 'Pizzaria Teste',
    })
    expect(toast.success).toHaveBeenCalledWith('Perfil atualizado com sucesso!')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows an error toast when saving scheduling settings fails', async () => {
    vi.mocked(getManagedRestaurant).mockResolvedValue({
      ...managedRestaurant,
      schedulingCapacityPerWindow: 7,
      schedulingEnabled: true,
    })
    vi.mocked(updateSchedulingSettings).mockRejectedValueOnce(
      new Error('Falha ao salvar'),
    )

    renderStoreProfile()

    const toggle = await screen.findByLabelText('Ativar agendamento')
    const capacity = screen.getByLabelText('Capacidade por janela')

    await waitFor(() => {
      expect(toggle).toBeChecked()
      expect(capacity).toHaveValue(7)
    })

    fireEvent.change(capacity, { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        'Ocorreu um erro ao atualizar perfil, tente novamente em instantes.',
      )
    })
    expect(toast.success).not.toHaveBeenCalled()
  })
})

describe('StoreProfileDialog tracking settings', () => {
  it('updates tracking toggle', async () => {
    renderStoreProfile()

    const toggle = await screen.findByLabelText('Ativar rastreamento')
    expect(toggle).not.toBeChecked()

    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => {
      expect(updateTrackingSettings).toHaveBeenCalledWith({ enabled: true })
    })
    expect(toast.success).toHaveBeenCalledWith('Perfil atualizado com sucesso!')
  })
})
