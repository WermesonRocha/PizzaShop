/* eslint-disable drizzle/enforce-delete-with-where */

import {
  authLinks,
  deliveryLocations,
  evaluations,
  orders,
  products,
  restaurantOpeningHours,
  restaurants,
  users,
} from './schema'
import { faker } from '@faker-js/faker'
import { db } from './connection'
import chalk from 'chalk'
import { orderItems } from './schema/order-items'
import { createId } from '@paralleldrive/cuid2'
import { eq } from 'drizzle-orm'

/**
 * Reset database
 */
await db.delete(orderItems)
await db.delete(deliveryLocations)
await db.delete(orders)
await db.delete(evaluations)
await db.delete(products)
await db.delete(restaurants)
await db.delete(authLinks)
await db.delete(users)

console.log(chalk.yellow('✔ Database reset'))

/**
 * Create customers
 */
const [customer1, customer2, customer3] = await db
  .insert(users)
  .values([
    {
      name: faker.person.fullName(),
      email: faker.internet.email(),
      role: 'customer',
    },
    {
      name: faker.person.fullName(),
      email: faker.internet.email(),
      role: 'customer',
    },
    {
      name: faker.person.fullName(),
      email: faker.internet.email(),
      role: 'customer',
    },
  ])
  .returning()

console.log(chalk.yellow('✔ Created customers'))

/**
 * Create restaurant manager
 */
const [manager] = await db
  .insert(users)
  .values({
    name: faker.person.fullName(),
    email: 'wermesonrocha2@gmail.com',
    role: 'manager',
  })
  .returning()

console.log(chalk.yellow('✔ Created manager'))

/**
 * Create delivery person
 */
const [deliveryPerson] = await db
  .insert(users)
  .values({
    name: faker.person.fullName(),
    email: 'entregador@pizzashop.dev',
    role: 'delivery',
  })
  .returning()

console.log(chalk.yellow('✔ Created delivery person'))

/**
 * Create restaurant
 */
const [restaurant] = await db
  .insert(restaurants)
  .values({
    name: faker.company.name(),
    description: faker.lorem.paragraph(),
    managerId: manager.id,
    schedulingEnabled: true,
    schedulingCapacityPerWindow: 3,
    trackingEnabled: true,
  })
  .returning()

console.log(chalk.yellow('✔ Created restaurant'))

/**
 * Associate delivery person with restaurant
 */
await db
  .update(users)
  .set({ restaurantId: restaurant.id })
  .where(eq(users.id, deliveryPerson.id))

/**
 * Create opening hours (all days)
 */
await db.insert(restaurantOpeningHours).values(
  Array.from({ length: 7 }, (_, dayOfWeek) => ({
    restaurantId: restaurant.id,
    dayOfWeek,
    openTime: '10:00',
    closeTime: '23:00',
    closed: false,
  })),
)

console.log(chalk.yellow('✔ Created opening hours'))

/**
 * Create products
 */
const availableProducts = await db
  .insert(products)
  .values([
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
    {
      name: faker.commerce.productName(),
      priceInCents: Number(
        faker.commerce.price({
          min: 190,
          max: 490,
          dec: 0,
        }),
      ),
      restaurantId: restaurant.id,
      stock: 100,
      description: faker.commerce.productDescription(),
    },
  ])
  .returning()

console.log(chalk.yellow('✔ Created products'))

const ordersToInsert: (typeof orders.$inferInsert)[] = []
const orderItemsToPush: (typeof orderItems.$inferInsert)[] = []

for (let i = 0; i < 200; i++) {
  const orderId = createId()

  const orderProducts = faker.helpers.arrayElements(availableProducts, {
    min: 1,
    max: 3,
  })

  let totalInCents = 0

  orderProducts.forEach((orderProduct) => {
    const quantity = faker.number.int({
      min: 1,
      max: 3,
    })

    totalInCents += orderProduct.priceInCents * quantity

    orderItemsToPush.push({
      orderId,
      productId: orderProduct.id,
      priceInCents: orderProduct.priceInCents,
      quantity,
    })
  })

  ordersToInsert.push({
    id: orderId,
    customerId: faker.helpers.arrayElement([customer1.id, customer2.id]),
    restaurantId: restaurant.id,
    status: faker.helpers.arrayElement([
      'pending',
      'canceled',
      'processing',
      'delivering',
      'delivered',
    ]),
    totalInCents,
    createdAt: faker.date.recent({
      days: 40,
    }),
  })
}

/**
 * Create scheduled orders for today
 */
const now = new Date()
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

const scheduledOrdersConfig: {
  hour: number
  minute: number
  status: (typeof orders.$inferInsert)['status']
  customerId: string
}[] = [
  { hour: 11, minute: 0, status: 'pending', customerId: customer1.id },
  { hour: 12, minute: 30, status: 'processing', customerId: customer2.id },
  { hour: 18, minute: 30, status: 'delivered', customerId: customer3.id },
  { hour: 19, minute: 0, status: 'pending', customerId: customer1.id },
  { hour: 19, minute: 15, status: 'pending', customerId: customer2.id },
  { hour: 20, minute: 0, status: 'canceled', customerId: customer3.id },
]

for (const config of scheduledOrdersConfig) {
  const orderId = createId()

  const orderProducts = faker.helpers.arrayElements(availableProducts, {
    min: 1,
    max: 3,
  })

  let totalInCents = 0

  orderProducts.forEach((orderProduct) => {
    const quantity = faker.number.int({
      min: 1,
      max: 3,
    })

    totalInCents += orderProduct.priceInCents * quantity

    orderItemsToPush.push({
      orderId,
      productId: orderProduct.id,
      priceInCents: orderProduct.priceInCents,
      quantity,
    })
  })

  ordersToInsert.push({
    id: orderId,
    customerId: config.customerId,
    restaurantId: restaurant.id,
    status: config.status,
    totalInCents,
    scheduledAt: new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      config.hour,
      config.minute,
    ),
    createdAt: faker.date.recent({
      days: 2,
    }),
  })
}

/**
 * Create a delivering order with delivery tracking fixtures
 */
const trackingOrderId = createId()
const trackingOrderProducts = faker.helpers.arrayElements(availableProducts, {
  min: 1,
  max: 3,
})

let trackingOrderTotalInCents = 0

trackingOrderProducts.forEach((orderProduct) => {
  const quantity = faker.number.int({
    min: 1,
    max: 3,
  })

  trackingOrderTotalInCents += orderProduct.priceInCents * quantity

  orderItemsToPush.push({
    orderId: trackingOrderId,
    productId: orderProduct.id,
    priceInCents: orderProduct.priceInCents,
    quantity,
  })
})

ordersToInsert.push({
  id: trackingOrderId,
  customerId: customer3.id,
  restaurantId: restaurant.id,
  status: 'delivering',
  totalInCents: trackingOrderTotalInCents,
  deliveryAddress: 'Av. Paulista, 1578 - Bela Vista, São Paulo - SP, 01310-200',
  deliveryLatitude: -23.561684,
  deliveryLongitude: -46.655981,
  assignedDeliveryPersonId: deliveryPerson.id,
  createdAt: new Date(Date.now() - 25 * 60 * 1000),
})

await db.insert(orders).values(ordersToInsert)
await db.insert(orderItems).values(orderItemsToPush)

const trackingRecordedAt = Date.now()

await db.insert(deliveryLocations).values([
  {
    orderId: trackingOrderId,
    latitude: -23.55052,
    longitude: -46.633308,
    accuracy: 12,
    recordedAt: new Date(trackingRecordedAt - 20 * 60 * 1000),
  },
  {
    orderId: trackingOrderId,
    latitude: -23.5534,
    longitude: -46.6402,
    accuracy: 10,
    recordedAt: new Date(trackingRecordedAt - 15 * 60 * 1000),
  },
  {
    orderId: trackingOrderId,
    latitude: -23.5571,
    longitude: -46.6487,
    accuracy: 8,
    recordedAt: new Date(trackingRecordedAt - 10 * 60 * 1000),
  },
  {
    orderId: trackingOrderId,
    latitude: -23.5609,
    longitude: -46.6549,
    accuracy: 6,
    recordedAt: new Date(trackingRecordedAt - 5 * 60 * 1000),
  },
])

console.log(chalk.yellow('✔ Created orders'))

/**
 * Create evaluations
 */
const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000)

const longComment =
  'A pizza chegou quentinha, com a borda crocante e o recheio muito bem distribuído. ' +
  'O atendimento pelo telefone foi educado, o pedido saiu no prazo prometido e a embalagem ' +
  'estava impecável, sem nenhum vazamento. ' +
  'Pontos de atenção: o refrigerante chegou sem gelo e a porção de borda recheada poderia ser ' +
  'um pouco maior pelo preço cobrado. Mesmo assim, foi uma das melhores experiências que tive ' +
  'pedindo pizza na região e com certeza voltarei a pedir nas próximas semanas. ' +
  'Recomendo especialmente a pizza de calabresa artesanal e a de quatro queijos, que estavam ' +
  'excelentes, com massa leve e assada no ponto certo. '.repeat(4)

const longResponse =
  'Muito obrigado pelo carinho e pela avaliação tão detalhada! Ficamos felizes em saber que a ' +
  'pizza chegou quentinha, com a borda crocante e o recheio bem distribuído. Sobre o gelo do ' +
  'refrigerante e o tamanho da borda recheada, já repassamos o feedback para a cozinha e para ' +
  'a logística para melhorarmos nas próximas entregas. Esperamos vê-lo em breve e agradecemos ' +
  'pela preferência e pela recomendação das nossas pizzas artesanais!'

const evaluationsToInsert: (typeof evaluations.$inferInsert)[] = [
  {
    customerId: customer1.id,
    restaurantId: restaurant.id,
    rate: 5,
    comment:
      'Melhor pizza da cidade! Massa leve, molho caseiro e entrega super rápida.',
    response:
      'Ficamos muito felizes com o seu elogio! Obrigado pela preferência e até a próxima.',
    respondedAt: daysAgo(29),
    status: 'published',
    featured: true,
    createdAt: daysAgo(30),
  },
  {
    customerId: customer2.id,
    restaurantId: restaurant.id,
    rate: 4,
    comment:
      'Pizza muito saborosa e bem servida. Só achei a embalagem um pouco apertada para o tamanho.',
    response:
      'Obrigado pelo retorno! Vamos avaliar embalagens maiores para as pizzas grandes.',
    respondedAt: daysAgo(26),
    status: 'published',
    featured: true,
    createdAt: daysAgo(27),
  },
  {
    customerId: customer3.id,
    restaurantId: restaurant.id,
    rate: 5,
    comment: longComment,
    response: longResponse,
    respondedAt: daysAgo(23),
    status: 'published',
    featured: false,
    createdAt: daysAgo(25),
  },
  {
    customerId: null,
    restaurantId: restaurant.id,
    rate: 3,
    comment:
      'Avaliação registrada sem vínculo de cliente. A pizza estava boa, mas demorou para chegar.',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    createdAt: daysAgo(22),
  },
  {
    customerId: customer1.id,
    restaurantId: restaurant.id,
    rate: 2,
    comment:
      'A massa estava um pouco dura e faltou queijo. O atendimento tentou resolver, mas demorou.',
    response:
      'Sentimos muito pela experiência e pelo tempo de espera. Entraremos em contato para resolver.',
    respondedAt: daysAgo(20),
    status: 'published',
    featured: false,
    createdAt: daysAgo(21),
  },
  {
    customerId: customer2.id,
    restaurantId: restaurant.id,
    rate: 1,
    comment:
      'Pedido chegou frio, com um sabor estranho e sem um dos itens. Não gostei da experiência.',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    createdAt: daysAgo(19),
  },
  {
    customerId: customer3.id,
    restaurantId: restaurant.id,
    rate: 4,
    comment:
      'Bom custo-benefício. A promoção de terça-feira vale muito a pena e a entrega foi dentro do prazo.',
    response: null,
    respondedAt: null,
    status: 'hidden',
    featured: false,
    createdAt: daysAgo(18),
  },
  {
    customerId: customer1.id,
    restaurantId: restaurant.id,
    rate: 5,
    comment:
      'Simplesmente perfeita! A borda recheada de catupiry é incrível e o atendimento é atencioso.',
    response: 'Que alegria ler isso! Muito obrigado pelo carinho.',
    respondedAt: daysAgo(16),
    status: 'published',
    featured: false,
    createdAt: daysAgo(17),
  },
  {
    customerId: customer2.id,
    restaurantId: restaurant.id,
    rate: 3,
    comment:
      'Pizza razoável. Nada excepcional, mas também não tenho reclamações graves. O preço poderia ser menor.',
    response: null,
    respondedAt: null,
    status: 'hidden',
    featured: false,
    createdAt: daysAgo(15),
  },
  {
    customerId: customer3.id,
    restaurantId: restaurant.id,
    rate: 5,
    comment:
      'Entrega rápida e pizza maravilhosa. A de quatro queijos virou minha favorita da casa!',
    response:
      'Fico feliz que a quatro queijos tenha conquistado o seu paladar! Obrigado pela avaliação.',
    respondedAt: daysAgo(13),
    status: 'published',
    featured: false,
    createdAt: daysAgo(14),
  },
  {
    customerId: customer1.id,
    restaurantId: restaurant.id,
    rate: 4,
    comment:
      'Muito boa! Pedi com borda de cheddar e chegou exatamente como eu esperava. Voltarei a pedir.',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    createdAt: daysAgo(12),
  },
  {
    customerId: customer2.id,
    restaurantId: restaurant.id,
    rate: 2,
    comment:
      'Demorou mais de uma hora para entregar e a pizza já chegou morna. O sabor é bom, mas o tempo decepcionou.',
    response:
      'Pedimos desculpas pelo atraso. Estamos ajustando a rota de entrega para melhorar o tempo.',
    respondedAt: daysAgo(10),
    status: 'hidden',
    featured: false,
    createdAt: daysAgo(11),
  },
  {
    customerId: customer3.id,
    restaurantId: restaurant.id,
    rate: 5,
    comment:
      'Atendimento nota dez, pizza deliciosa e ainda ganhei um refrigerante na primeira compra pelo app.',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    createdAt: daysAgo(9),
  },
  {
    customerId: customer1.id,
    restaurantId: restaurant.id,
    rate: 3,
    comment:
      'A pizza de marguerita estava boa, mas faltou manjericão fresco. O restante do pedido veio correto.',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    createdAt: daysAgo(7),
  },
  {
    customerId: customer2.id,
    restaurantId: restaurant.id,
    rate: 4,
    comment:
      'Gostei bastante do sabor e da quantidade de recheio. A única sugestão é incluir mais opções de bebidas.',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    createdAt: daysAgo(4),
  },
  {
    customerId: customer3.id,
    restaurantId: restaurant.id,
    rate: 5,
    comment:
      'Pedi pela primeira vez e já virou a favorita da família. Tudo chegou quente e bem embalado!',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    createdAt: daysAgo(1),
  },
]

await db.insert(evaluations).values(evaluationsToInsert)

console.log(chalk.yellow('✔ Created evaluations'))

console.log(chalk.greenBright('Database seeded successfully!'))

process.exit()
