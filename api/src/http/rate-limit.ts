export interface RateLimiterOptions {
  limit: number
  windowMs: number
  now?: () => number
}

export interface RateLimitResult {
  allowed: boolean
  retryAfterSeconds: number
}

export function createRateLimiter(options: RateLimiterOptions): {
  check(key: string): RateLimitResult
  clear(): void
  size(): number
} {
  const { limit, windowMs } = options
  const now = options.now ?? (() => Date.now())
  const store = new Map<string, number[]>()
  let lastSweep = now()

  function sweep(current: number): void {
    if (current - lastSweep < windowMs) {
      return
    }

    for (const [key, timestamps] of store) {
      const valid = timestamps.filter(
        (timestamp) => timestamp > current - windowMs,
      )
      if (valid.length === 0) {
        // eslint-disable-next-line drizzle/enforce-delete-with-where
        store.delete(key)
      } else {
        store.set(key, valid)
      }
    }

    lastSweep = current
  }

  return {
    check(key: string): RateLimitResult {
      const current = now()
      sweep(current)

      const timestamps = (store.get(key) ?? []).filter(
        (timestamp) => timestamp > current - windowMs,
      )

      if (timestamps.length >= limit) {
        store.set(key, timestamps)
        const retryAfterMs = timestamps[0] + windowMs - current
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        }
      }

      timestamps.push(current)
      store.set(key, timestamps)
      return { allowed: true, retryAfterSeconds: 0 }
    },
    clear(): void {
      store.clear()
    },
    size(): number {
      return store.size
    },
  }
}
