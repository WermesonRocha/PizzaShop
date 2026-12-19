import Elysia from 'elysia'
import { authentication } from '../authentication'
import { addClient, removeClient } from '../events'

export const events = new Elysia().use(authentication).get(
  '/events',
  async ({ getManagedRestaurantId, set }) => {
    const restaurantId = await getManagedRestaurantId()

    let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null
    let heartbeat: ReturnType<typeof setInterval> | null = null

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controllerRef = controller
        addClient(restaurantId, controller)
        controller.enqueue(new TextEncoder().encode(': connected\n\n'))

        heartbeat = setInterval(() => {
          try {
            controller.enqueue(new TextEncoder().encode(': keep-alive\n\n'))
          } catch {
            if (heartbeat) clearInterval(heartbeat)
            heartbeat = null
          }
        }, 5000)
      },
      cancel() {
        if (heartbeat) {
          clearInterval(heartbeat)
          heartbeat = null
        }
        if (controllerRef) {
          removeClient(restaurantId, controllerRef)
          controllerRef = null
        }
      },
    })

    set.headers['content-type'] = 'text/event-stream'
    set.headers['cache-control'] = 'no-cache'
    set.headers['connection'] = 'keep-alive'

    return stream
  },
)