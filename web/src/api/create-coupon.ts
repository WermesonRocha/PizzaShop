import { api } from '@/lib/axios'

export type CreateCouponInput = {
  code: string
  discountType: 'percentage' | 'fixed'
  discountValue: number
  expiresAt?: string
  isActive?: boolean
  maxDiscount?: number
  minOrderValue?: number
  usageLimit?: number
}

export async function createCoupon(input: CreateCouponInput): Promise<void> {
  await api.post('/coupons', input)
}
