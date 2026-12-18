import Elysia, { Static, t } from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { products } from '@/db/schema'
import { and, eq, inArray } from 'drizzle-orm'

const productSchema = t.Object({
  id: t.Optional(t.String()),
  name: t.String({ minLength: 1, maxLength: 80 }),
  description: t.Optional(t.String({ maxLength: 500 })),
  price: t.Number({ minimum: 0, maximum: 100000 }),
  available: t.Optional(t.Boolean()),
  stock: t.Optional(t.Integer({ minimum: 0 })),
})

export const updateMenu = new Elysia().use(authentication).put(
  '/menu',
  async ({ getManagedRestaurantId, set, body }) => {
    const restaurantId = await getManagedRestaurantId()

    const {
      products: { deletedProductIds, newOrUpdatedProducts },
    } = body

    if (deletedProductIds.length > 0) {
      await db
        .delete(products)
        .where(
          and(
            inArray(products.id, deletedProductIds),
            eq(products.restaurantId, restaurantId),
          ),
        )
    }

    type Product = Static<typeof productSchema>
    type ProductWithId = Required<Product>
    type ProductWithoutId = Omit<Product, 'id'>

    const updatedProducts = newOrUpdatedProducts.filter(
      (product): product is ProductWithId => {
        return !!product.id
      },
    )

    if (updatedProducts.length > 0) {
      await Promise.all(
        updatedProducts.map((product) => {
          return db
            .update(products)
            .set({
              name: product.name,
              description: product.description,
              priceInCents: product.price * 100,
              ...(product.available !== undefined && { available: product.available }),
              ...(product.stock !== undefined && { stock: product.stock }),
            })
            .where(
              and(
                eq(products.id, product.id),
                eq(products.restaurantId, restaurantId),
              ),
            )
        }),
      )
    }

    const newProducts = newOrUpdatedProducts.filter(
      (product): product is ProductWithoutId => {
        return !product.id
      },
    )

    if (newProducts.length) {
      await db.insert(products).values(
        newProducts.map((product) => {
          return {
            name: product.name,
            description: product.description,
            priceInCents: product.price * 100,
            restaurantId,
            available: product.available ?? true,
            stock: product.stock ?? 0,
          }
        }),
      )
    }

    set.status = 204
  },
  {
    body: t.Object({
      products: t.Object({
        newOrUpdatedProducts: t.Array(productSchema),
        deletedProductIds: t.Array(t.String()),
      }),
    }),
  },
)
