import Elysia, { t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { coupons } from '@/db/schema'
import { eq } from 'drizzle-orm'

const codeRegex = /^[A-Z0-9_-]{3,20}$/

export const createCoupon = new Elysia().use(authentication).post(
  '/coupons',
  async ({ getManagedRestaurantId, set, body }) => {
    const restaurantId = await getManagedRestaurantId()

    const code = body.code.trim().toUpperCase()
    if (!codeRegex.test(code)) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Código inválido.' }
    }

    const existing = await db.query.coupons.findFirst({
      where: (fields, { eq, and }) =>
        and(eq(fields.restaurantId, restaurantId), eq(fields.code, code)),
    })
    if (existing) {
      set.status = 409
      return { code: 'CONFLICT', message: 'Código já existe.' }
    }

    if (body.discountType === 'percentage' && (body.discountValue < 0 || body.discountValue > 100)) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Percentual inválido (0-100).' }
    }
    if (body.discountType === 'fixed' && body.discountValue < 0) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Valor inválido.' }
    }

    if (body.minOrderValue !== undefined && body.minOrderValue < 0) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Valor mínimo inválido.' }
    }
    if (body.maxDiscount !== undefined && body.maxDiscount < 0) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Desconto máximo inválido.' }
    }
    if (body.usageLimit !== undefined && body.usageLimit < 1) {
      set.status = 400
      return { code: 'BAD_REQUEST', message: 'Limite de uso inválido.' }
    }

    await db.insert(coupons).values({
      code,
      discountType: body.discountType,
      discountValue: body.discountValue,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      isActive: body.isActive ?? true,
      maxDiscount: body.maxDiscount ?? null,
      minOrderValue: body.minOrderValue ?? 0,
      restaurantId,
      usageLimit: body.usageLimit ?? null,
    })

    set.status = 201
  },
  {
    body: t.Object({
      code: t.String({ minLength: 3, maxLength: 20 }),
      discountType: t.Union([t.Literal('percentage'), t.Literal('fixed')]),
      discountValue: t.Integer({ minimum: 0 }),
      expiresAt: t.Optional(t.String()),
      isActive: t.Optional(t.Boolean()),
      maxDiscount: t.Optional(t.Integer({ minimum: 0 })),
      minOrderValue: t.Optional(t.Integer({ minimum: 0 })),
      usageLimit: t.Optional(t.Integer({ minimum: 1 })),
    }),
  },
)