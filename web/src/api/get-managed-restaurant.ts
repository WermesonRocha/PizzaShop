import { api } from '@/lib/axios'

export interface GetManagedRestaurantResponse {
  autoPrintOnApprove: boolean
  createdAt: Date | null
  description: string | null
  id: string
  managerId: string | null
  name: string
  schedulingCapacityPerWindow: number
  schedulingEnabled: boolean
  trackingEnabled: boolean
  updatedAt: Date | null
}

export async function getManagedRestaurant() {
  const { data } = await api.get<GetManagedRestaurantResponse>(
    '/managed-restaurant',
  )
  return data
}
