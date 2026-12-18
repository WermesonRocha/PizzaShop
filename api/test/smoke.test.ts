import { describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'

const app = buildApp()

describe('smoke', () => {
  it('protege GET /me sem cookie', async () => {
    const response = await app.handle(new Request('http://localhost/me'))
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })
})
