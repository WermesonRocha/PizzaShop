import axios, { isAxiosError } from 'axios'

import { env } from '@/env'
import { handleSessionExpired } from '@/lib/session'

export const api = axios.create({
  baseURL: env.VITE_API_URL,
  withCredentials: true,
})

if (env.VITE_ENABLE_API_DELAY) {
  api.interceptors.request.use(async (config) => {
    await new Promise((resolve) =>
      setTimeout(resolve, Math.round(Math.random() * 3000)),
    )
    return config
  })
}

/**
 * Qualquer 401 significa que a sessão não é mais válida (token expirado,
 * revogado ou usuário sem permissão de restaurante). Nesses casos a sessão
 * local deve ser destruída e o usuário levado ao login.
 *
 * Endpoints de autenticação são ignorados porque um 401 ali faz parte do
 * fluxo normal (link inválido/expirado) e não há sessão a encerrar.
 */
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (isAxiosError(error) && error.response?.status === 401) {
      const url = error.config?.url ?? ''
      const isAuthEndpoint =
        url.startsWith('/authenticate') || url.startsWith('/sign-out')

      if (!isAuthEndpoint) {
        handleSessionExpired()
      }
    }

    return Promise.reject(error)
  },
)
