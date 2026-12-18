// In-memory SSE client registry (single-instance only).
const clients = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>()

const encoder = new TextEncoder()

export function addClient(restaurantId: string, controller: ReadableStreamDefaultController<Uint8Array>) {
  if (!clients.has(restaurantId)) {
    clients.set(restaurantId, new Set())
  }
  clients.get(restaurantId)!.add(controller)
}

export function removeClient(restaurantId: string, controller: ReadableStreamDefaultController<Uint8Array>) {
  const set = clients.get(restaurantId)
  if (!set) return
  set.delete(controller)
  if (set.size === 0) {
    clients.delete(restaurantId)
  }
}

export function broadcast(restaurantId: string, event: string, data: unknown) {
  const set = clients.get(restaurantId)
  if (!set || set.size === 0) return

  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  const encoded = encoder.encode(payload)

  for (const controller of [...set]) {
    try {
      controller.enqueue(encoded)
    } catch {
      set.delete(controller)
    }
  }

  if (set.size === 0) {
    clients.delete(restaurantId)
  }
}