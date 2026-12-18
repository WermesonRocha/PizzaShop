import { api } from '@/lib/axios'

export type UpdateMenuProduct = {
  id?: string
  name: string
  description?: string
  price: number
  available?: boolean
  stock?: number
}

export type UpdateMenuInput = {
  products: {
    newOrUpdatedProducts: UpdateMenuProduct[]
    deletedProductIds: string[]
  }
}

export async function updateMenu(input: UpdateMenuInput): Promise<void> {
  await api.put('/menu', input)
}
