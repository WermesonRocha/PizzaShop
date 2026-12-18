import { describe, expect, it } from 'bun:test'
import { createRateLimiter } from '@/http/rate-limit'

describe('rate limiter', () => {
  it('permite até o limite, bloqueia com retryAfter e libera após a janela', () => {
    let current = 0
    const limiter = createRateLimiter({
      limit: 2,
      windowMs: 1000,
      now: () => current,
    })
    expect(limiter.check('k').allowed).toBe(true)
    expect(limiter.check('k').allowed).toBe(true)
    const blocked = limiter.check('k')
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0)
    current += 1001
    expect(limiter.check('k').allowed).toBe(true)
  })

  it('remove chaves expiradas na limpeza periódica', () => {
    let current = 0
    const limiter = createRateLimiter({
      limit: 2,
      windowMs: 1000,
      now: () => current,
    })
    limiter.check('antigo')
    expect(limiter.size()).toBe(1)
    current += 2000
    limiter.check('novo')
    expect(limiter.size()).toBe(1)
  })
})
