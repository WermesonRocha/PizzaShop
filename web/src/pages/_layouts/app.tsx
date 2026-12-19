import { isAxiosError } from 'axios'
import { useEffect, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'

import type { GetProfileResponse } from '@/api/get-profile'
import { CommandPalette } from '@/components/command-palette'
import { Header } from '@/components/header'
import { AuthContext } from '@/hooks/use-auth'
import { useOrderEvents } from '@/hooks/use-order-events'
import { api } from '@/lib/axios'
import { registerSessionExpiredHandler } from '@/lib/session'

export function AppLayout() {
  const navigate = useNavigate()
  const { unreadCount } = useOrderEvents()
  const [authStatus, setAuthStatus] = useState<
    'loading' | 'authenticated' | 'unauthenticated'
  >('loading')
  const [user, setUser] = useState<GetProfileResponse | null>(null)

  useEffect(() => {
    // O interceptor global de 401 encerra a sessão e chama este handler.
    return registerSessionExpiredHandler(() => {
      navigate('/sign-in', { replace: true })
    })
  }, [navigate])

  useEffect(() => {
    let isActive = true

    // Verifica a sessão antes de renderizar as rotas privadas.
    api
      .get<GetProfileResponse>('/me')
      .then((response) => {
        if (isActive) {
          setUser(response.data)
          setAuthStatus('authenticated')
        }
      })
      .catch((error) => {
        if (isAxiosError(error)) {
          const status = error.response?.status

          if (status === 401) {
            navigate('/sign-in', { replace: true })
          }
        }
        if (isActive) {
          setAuthStatus('unauthenticated')
        }
      })

    return () => {
      isActive = false
    }
  }, [navigate])

  if (authStatus === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground">Carregando...</p>
      </div>
    )
  }

  if (authStatus === 'unauthenticated') {
    return null
  }

  return (
    <AuthContext.Provider value={user}>
      <div className="flex min-h-screen flex-col antialiased">
        <Header unreadCount={unreadCount} />
        <CommandPalette />

        <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 p-4 pt-6 sm:p-6 lg:p-8 lg:pt-6">
          <Outlet />
        </div>
      </div>
    </AuthContext.Provider>
  )
}
