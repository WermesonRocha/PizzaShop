import { api } from '@/lib/axios'

export type Order = {
  orderId: string
  createdAt: string
  status: 'pending' | 'canceled' | 'processing' | 'delivering' | 'delivered'
  customerName: string
  total: number
}

export interface GetOrdersQuery {
  customerName?: string | null
  from?: string | null
  orderId?: string | null
  pageIndex?: number | null
  perPage?: number | null
  status?: Order['status'] | null
  to?: string | null
}

export interface GetOrdersResponse {
  orders: Order[]
  meta: {
    pageIndex: number
    perPage: number
    totalCount: number
  }
}

export async function getOrders({
  customerName,
  from,
  orderId,
  pageIndex,
  perPage,
  status,
  to,
}: GetOrdersQuery) {
  const { data } = await api.get<GetOrdersResponse>('/orders', {
    params: {
      customerName,
      from,
      orderId,
      pageIndex: pageIndex ?? 0,
      perPage: perPage ?? 10,
      status,
      to,
    },
  })
  return data
}
