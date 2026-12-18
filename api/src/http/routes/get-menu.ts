import Elysia from 'elysia'
import { authentication } from '../authentication'
import { db } from '@/db/connection'
import { products } from '@/db/schema'
import { asc } from 'drizzle-orm'

export const getMenu = new Elysia().use(authentication).get(
  '/menu',
  async ({ getManagedRestaurantId }) => {
    const restaurantId = await getManagedRestaurantId()

    const menuProducts = await db.query.products.findMany({
      where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
      orderBy: (fields, { asc }) => asc(fields.name),
    })

    return {
      products: menuProducts.map((product) => ({
        id: product.id,
        name: product.name,
        description: product.description,
        priceInCents: product.priceInCents,
        available: product.available,
        stock: product.stock,
        createdAt: product.createdAt,
      })),
    }
  },
)