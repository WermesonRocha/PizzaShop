import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getManagedRestaurant } from '@/api/get-managed-restaurant'
import { getOrderTracking } from '@/api/get-order-tracking'
import { getOrders, type Order } from '@/api/get-orders'
import { getOrderDetails } from '@/api/get-orders-details'

import { Orders } from './orders'

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

vi.mock('@/api/get-orders', () => ({ getOrders: vi.fn() }))
vi.mock('@/api/get-orders-details', () => ({ getOrderDetails: vi.fn() }))
vi.mock('@/api/get-managed-restaurant', () => ({
  getManagedRestaurant: vi.fn(),
}))
vi.mock('@/api/get-order-tracking', () => ({ getOrderTracking: vi.fn() }))

const managedRestaurant = {
  autoPrintOnApprove: false,
  createdAt: null,
  description: 'Pizzaria Teste',
  id: 'restaurant-1',
  managerId: 'manager-1',
  name: 'Pizzaria Teste',
  schedulingCapacityPerWindow: 5,
  schedulingEnabled: false,
  trackingEnabled: true,
  updatedAt: null,
}

const deliveringOrder: Order = {
  orderId: 'order-delivering-1',
  createdAt: '2026-12-19T19:00:00-03:00',
  scheduledAt: null,
  status: 'delivering',
  customerName: 'Carlos Entrega',
  total: 4200,
}

function ordersResponse(orders: Order[]) {
  return {
    orders,
    meta: { pageIndex: 0, perPage: 10, totalCount: orders.length },
  }
}

function renderOrders(initialEntries = ['/orders']) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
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

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  vi.mocked(getOrders).mockResolvedValue(ordersResponse([deliveringOrder]))
  vi.mocked(getOrderDetails).mockResolvedValue({
    id: deliveringOrder.orderId,
    createdAt: deliveringOrder.createdAt,
    scheduledAt: deliveringOrder.scheduledAt,
    status: deliveringOrder.status,
    totalInCents: deliveringOrder.total,
    customer: {
      email: 'carlos@example.com',
      name: deliveringOrder.customerName,
      phone: '11999999999',
    },
    orderItems: [
      {
        id: 'item-1',
        priceInCents: deliveringOrder.total,
        product: { name: 'Pizza Calabresa' },
        quantity: 1,
      },
    ],
  })
  vi.mocked(getManagedRestaurant).mockResolvedValue(managedRestaurant)
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('Orders tracking', () => {
  it('shows Rastrear button for delivering orders', async () => {
    renderOrders()
    expect(await screen.findByText('Carlos Entrega')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Rastrear/i }),
    ).toBeInTheDocument()
  })

  it('opens tracking dialog with ETA, last update and trajectory', async () => {
    vi.mocked(getOrderTracking).mockResolvedValue({
      orderId: deliveringOrder.orderId,
      status: 'delivering',
      trackingEnabled: true,
      deliveryLocation: {
        latitude: -23.55,
        longitude: -46.63,
        accuracy: 10,
        recordedAt: '2026-12-19T19:05:00-03:00',
      },
      customerLocation: { latitude: -23.56, longitude: -46.64 },
      trajectory: [
        {
          latitude: -23.54,
          longitude: -46.62,
          recordedAt: '2026-12-19T19:04:00-03:00',
        },
        {
          latitude: -23.55,
          longitude: -46.63,
          recordedAt: '2026-12-19T19:05:00-03:00',
        },
      ],
      etaMinutes: 12,
    })

    renderOrders()
    fireEvent.click(await screen.findByRole('button', { name: /Rastrear/i }))

    expect(
      await screen.findByText(/Rastreamento do pedido/i),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.getByText(/ETA \(estimativa\): 12 min/i),
      ).toBeInTheDocument(),
    )
    expect(screen.getByText(/Última atualização/i)).toBeInTheDocument()
  })

  it('shows tracking disabled state', async () => {
    vi.mocked(getOrderTracking).mockResolvedValue({
      orderId: deliveringOrder.orderId,
      status: 'delivering',
      trackingEnabled: false,
      deliveryLocation: null,
      customerLocation: null,
      trajectory: [],
      etaMinutes: null,
    })

    renderOrders()
    fireEvent.click(await screen.findByRole('button', { name: /Rastrear/i }))

    expect(
      await screen.findByText(/Rastreamento desativado/i),
    ).toBeInTheDocument()
  })
})
