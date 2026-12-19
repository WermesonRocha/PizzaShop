import { api } from '@/lib/axios'

import { Order } from './get-orders'

export interface OrderTrackingLocation {
  latitude: number
  longitude: number
  accuracy: number | null
  recordedAt: string
}

export interface OrderTrackingPoint {
  latitude: number
  longitude: number
  recordedAt: string
}

export interface CustomerLocation {
  latitude: number
  longitude: number
}

export interface GetOrderTrackingResponse {
  orderId: string
  status: Order['status']
  trackingEnabled: boolean
  deliveryLocation: OrderTrackingLocation | null
  customerLocation: CustomerLocation | null
  trajectory: OrderTrackingPoint[]
  etaMinutes: number | null
}

export async function getOrderTracking(orderId: string) {
  const { data } = await api.get<GetOrderTrackingResponse>(
    `/orders/${orderId}/tracking`,
  )
  return data
}
