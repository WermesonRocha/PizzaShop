import axios from 'axios'

import { env } from '@/env'
import { queryClient } from '@/lib/react-query'

const THEME_STORAGE_KEY = '@pizzashop-theme'

let sessionExpiredHandler: (() => void) | null = null
let lastHandledAt = 0

/**
 * Registra o callback responsável por redirecionar para a tela de login.
 * Retorna uma função de limpeza para uso em efeitos do React.
 */
export function registerSessionExpiredHandler(handler: () => void) {
  sessionExpiredHandler = handler

  return () => {
    if (sessionExpiredHandler === handler) {
      sessionExpiredHandler = null
    }
  }
}

/**
 * Remove todos os dados de sessão mantidos no cliente.
 *
 * - Cache do React Query (perfil, pedidos, métricas etc.).
 * - localStorage (filtros, preferências de pedido). O tema é preservado por
 *   ser apenas preferência visual, não dado de sessão.
 * - Cookies acessíveis via JS. O cookie `auth` é httpOnly, então é invalidado
 *   no servidor pelo endpoint `/sign-out`.
 */
export function destroyClientSession() {
  queryClient.clear()

  try {
    const keysToRemove: string[] = []

    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)

      if (key && key !== THEME_STORAGE_KEY) {
        keysToRemove.push(key)
      }
    }

    keysToRemove.forEach((key) => localStorage.removeItem(key))
  } catch {
    // localStorage pode estar indisponível (modo privado, políticas do browser).
  }

  try {
    document.cookie.split(';').forEach((cookie) => {
      const name = cookie.split('=')[0]?.trim()

      if (name) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
      }
    })
  } catch {
    // document.cookie pode estar indisponível.
  }
}

function invalidateServerCookie() {
  // Requisição direta com axios para não reentrar no interceptor de 401.
  axios
    .post(`${env.VITE_API_URL}/sign-out`, undefined, { withCredentials: true })
    .catch(() => {
      // A sessão já está inválida; falha ao limpar o cookie é irrelevante.
    })
}

/**
 * Encerra a sessão do cliente e redireciona para o login.
 *
 * Chamado por qualquer resposta 401 da API. O guard por tempo evita que
 * várias requisições concorrentes disparem o fluxo repetidamente.
 */
export function handleSessionExpired() {
  const now = Date.now()

  if (now - lastHandledAt < 2000) {
    return
  }

  lastHandledAt = now

  destroyClientSession()
  invalidateServerCookie()

  if (sessionExpiredHandler) {
    sessionExpiredHandler()
    return
  }

  if (typeof window !== 'undefined') {
    window.location.replace('/sign-in')
  }
}

export function resetSessionExpiredGuard() {
  lastHandledAt = 0
}
