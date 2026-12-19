import { api } from '@/lib/axios'

export async function deleteCoupon(id: string): Promise<void> {
  await api.delete(`/coupons/${id}`)
}
