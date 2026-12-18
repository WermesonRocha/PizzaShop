import { api } from '@/lib/axios'

export interface GetProfileResponse {
  createdAt: Date | null
  email: string
  id: string
  name: string
  phone: string | null
  restaurantId: string | null
  role: 'admin' | 'customer' | 'delivery' | 'kitchen' | 'manager'
  updatedAt: Date | null
}

export async function getProfile() {
  const { data } = await api.get<GetProfileResponse>('/me')
  return data
}
