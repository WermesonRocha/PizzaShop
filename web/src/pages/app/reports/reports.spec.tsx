import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { vi } from 'vitest'

import { Reports } from './reports'

vi.mock('@/api/get-reports-summary', () => ({
  getReportsSummary: vi.fn().mockResolvedValue({
    averageTicket: 1000,
    canceledOrders: 0,
    orders: 1,
    receipt: 2000,
  }),
}))

vi.mock('@/api/get-orders', () => ({
  getOrders: vi.fn().mockResolvedValue({
    meta: { pageIndex: 0, perPage: 10, totalCount: 1 },
    orders: [],
  }),
}))

vi.mock('@/api/get-popular-products', () => ({
  getPopularProducts: vi.fn().mockResolvedValue([]),
}))

describe('Reports', () => {
  it('should render title', () => {
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <Reports />
      </QueryClientProvider>,
    )

    expect(
      screen.getByRole('heading', { name: 'Relatórios' }),
    ).toBeInTheDocument()
  })
})
