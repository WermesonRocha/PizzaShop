import Elysia from 'elysia'
import { authentication } from '../authentication'
import { addClient, removeClient } from '../events'

export const events = new Elysia().use(authentication).get(
  '/events',
  async ({ getManagedRestaurantId, set }) => {
    const restaurantId = await getManagedRestaurantId()

    let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controllerRef = controller
        addClient(restaurantId, controller)
        controller.enqueue(new TextEncoder().encode(': connected\n\n'))
      },
      cancel() {
        if (controllerRef) {
          removeClient(restaurantId, controllerRef)
        }
      },
    })

    set.headers['content-type'] = 'text/event-stream'
    set.headers['cache-control'] = 'no-cache'
    set.headers['connection'] = 'keep-alive'

    return stream
  },
)