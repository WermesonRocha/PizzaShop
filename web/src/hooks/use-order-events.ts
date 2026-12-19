import { useQueryClient } from '@tanstack/react-query'
import { format, isValid, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { toast } from 'sonner'

import { env } from '@/env'

type OrderCreatedPayload = {
  orderId: string
  status: string
  customerName: string
  totalInCents: number
  createdAt: string
  scheduledAt: string | null
}

function formatScheduledToast(data: OrderCreatedPayload) {
  if (!data.scheduledAt) return `Novo pedido de ${data.customerName}`
  const scheduledDate = parseISO(data.scheduledAt)
  if (!isValid(scheduledDate)) {
    return `Novo pedido de ${data.customerName}`
  }
  return `Novo pedido de ${data.customerName} — agendado para ${format(
    scheduledDate,
    "dd/MM/yyyy 'às' HH:mm",
    { locale: ptBR },
  )}`
}

type OrderUpdatedPayload = {
  orderId: string
  status: string
}

let hasUserInteracted = false

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = 880
    gain.gain.value = 0.1
    osc.start()
    osc.stop(ctx.currentTime + 0.15)
  } catch {
    // silent fallback
  }
}

export function useOrderEvents() {
  const queryClient = useQueryClient()
  const location = useLocation()
  const [unreadCount, setUnreadCount] = useState(0)
  const eventSourceRef = useRef<EventSource | null>(null)
  const initializedRef = useRef(false)

  const resetUnread = useCallback(() => setUnreadCount(0), [])

  useEffect(() => {
    if (location.pathname === '/orders') {
      resetUnread()
    }
  }, [location.pathname, resetUnread])

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true

    const url = `${env.VITE_API_URL}/events`
    const es = new EventSource(url, { withCredentials: true })
    eventSourceRef.current = es

    es.addEventListener('order.created', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as OrderCreatedPayload
        setUnreadCount((c) => c + 1)
        toast.success(formatScheduledToast(data))
        queryClient.invalidateQueries({ queryKey: ['orders'] })
        queryClient.invalidateQueries({ queryKey: ['metrics'] })
        if (hasUserInteracted) playBeep()
      } catch {
        // ignore parse errors
      }
    })

    es.addEventListener('order.updated', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as OrderUpdatedPayload
        toast.info(`Pedido ${data.orderId} → ${data.status}`)
        queryClient.invalidateQueries({ queryKey: ['orders'] })
        queryClient.invalidateQueries({ queryKey: ['metrics'] })
      } catch {
        // ignore parse errors
      }
    })

    es.onerror = () => {
      // EventSource handles reconnection automatically
    }

    return () => {
      es.close()
      eventSourceRef.current = null
      initializedRef.current = false
    }
  }, [queryClient])

  useEffect(() => {
    const handler = () => {
      hasUserInteracted = true
    }
    window.addEventListener('click', handler, { once: true })
    return () => window.removeEventListener('click', handler)
  }, [])

  return { unreadCount, resetUnread }
}
