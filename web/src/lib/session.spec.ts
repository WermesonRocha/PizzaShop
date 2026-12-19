import axios from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '@/lib/react-query'
import {
  destroyClientSession,
  handleSessionExpired,
  registerSessionExpiredHandler,
  resetSessionExpiredGuard,
} from '@/lib/session'

vi.mock('axios', () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: {} }),
  },
}))

const postMock = vi.mocked(axios.post)

describe('session', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryClient.clear()
    localStorage.clear()
    document.cookie = 'session_hint=abc; path=/'
    resetSessionExpiredGuard()
    registerSessionExpiredHandler(() => {})
  })

  it('destroys cached queries and stored client session data', () => {
    queryClient.setQueryData(['profile'], { id: 'user-1' })
    localStorage.setItem(
      'pizzashop:orders:filters:v1',
      '{"customerName":"Ana"}',
    )
    localStorage.setItem('@pizzashop-theme', 'dark')

    destroyClientSession()

    expect(queryClient.getQueryData(['profile'])).toBeUndefined()
    expect(localStorage.getItem('pizzashop:orders:filters:v1')).toBeNull()
    // Preferência visual não é dado de sessão e deve ser preservada.
    expect(localStorage.getItem('@pizzashop-theme')).toBe('dark')
    expect(document.cookie).not.toContain('session_hint=abc')
  })

  it('invalidates the server cookie and redirects on a 401 session error', () => {
    const redirect = vi.fn()
    registerSessionExpiredHandler(redirect)
    localStorage.setItem('pizzashop:orders:filters:v1', '{}')

    handleSessionExpired()

    expect(redirect).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('pizzashop:orders:filters:v1')).toBeNull()
    expect(postMock).toHaveBeenCalledWith(
      expect.stringContaining('/sign-out'),
      undefined,
      { withCredentials: true },
    )
  })

  it('ignores repeated 401 events in a short window', () => {
    const redirect = vi.fn()
    registerSessionExpiredHandler(redirect)

    handleSessionExpired()
    handleSessionExpired()

    expect(redirect).toHaveBeenCalledTimes(1)
  })
})
