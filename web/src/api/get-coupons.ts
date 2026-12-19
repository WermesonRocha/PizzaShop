import { api } from '@/lib/axios'

export type Coupon = {
  id: string
  code: string
  discountType: 'percentage' | 'fixed'
  discountValue: number
  minOrderValue: number
  maxDiscount: number | null
  usageLimit: number | null
  usedCount: number
  expiresAt: string | null
  isActive: boolean
  createdAt: string | null
}

export type GetCouponsResponse = {
  coupons: Coupon[]
}

export async function getCoupons(): Promise<GetCouponsResponse> {
  const { data } = await api.get<GetCouponsResponse>('/coupons')
  return data
}
