import { api } from '@/lib/axios'

export type MenuProduct = {
  id: string
  name: string
  description: string | null
  priceInCents: number
  available: boolean
  stock: number
  createdAt: string | null
}

export type GetMenuResponse = {
  products: MenuProduct[]
}

export async function getMenu(): Promise<GetMenuResponse> {
  const { data } = await api.get<GetMenuResponse>('/menu')
  return data
}
