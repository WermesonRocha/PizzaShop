import { render, screen } from '@testing-library/react'

import type { GetOrderDetailsResponse } from '@/api/get-orders-details'

import { OrderReceipt } from './order-receipt'

const order: GetOrderDetailsResponse = {
  id: 'order-123',
  createdAt: '2026-12-18T10:00:00.000Z',
  status: 'pending',
  totalInCents: 2000,
  customer: {
    name: 'Cliente Teste',
    email: 'c@test.com',
    phone: '11999999999',
  },
  orderItems: [
    { id: 'i1', priceInCents: 1000, quantity: 2, product: { name: 'Pizza' } },
  ],
}

describe('OrderReceipt', () => {
  it('should render order details', () => {
    render(<OrderReceipt order={order} restaurantName="Pizzaria Teste" />)

    expect(screen.getByText('Pizzaria Teste')).toBeInTheDocument()
    expect(screen.getByText('Cliente Teste')).toBeInTheDocument()
    expect(screen.getByText('Pizza')).toBeInTheDocument()
    expect(screen.getByText('Pedido: order-123')).toBeInTheDocument()
  })
})
