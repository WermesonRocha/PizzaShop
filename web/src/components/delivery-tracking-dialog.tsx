import 'leaflet/dist/leaflet.css'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { format, isValid, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import * as L from 'leaflet'
import { Component, type ReactNode, useEffect, useState } from 'react'
import { MapContainer, Marker, Polyline, TileLayer } from 'react-leaflet'

import {
  CustomerLocation,
  getOrderTracking,
  GetOrderTrackingResponse,
  OrderTrackingLocation,
  OrderTrackingPoint,
} from '@/api/get-order-tracking'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { env } from '@/env'

const DEFAULT_CENTER: L.LatLngExpression = [-23.5505, -46.6333]

const DELIVERY_MARKER_ICON = L.divIcon({
  className: 'pizzashop-delivery-marker',
  html: '<span role="img" aria-label="Entregador" style="display:block;width:18px;height:18px;border-radius:9999px;border:3px solid #fff;background:#059669;box-shadow:0 0 0 2px rgba(0,0,0,0.3);"></span><span class="sr-only">Entregador</span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

const CUSTOMER_MARKER_ICON = L.divIcon({
  className: 'pizzashop-customer-marker',
  html: '<span role="img" aria-label="Cliente" style="display:block;width:18px;height:18px;border-radius:9999px;border:3px solid #fff;background:#e11d48;box-shadow:0 0 0 2px rgba(0,0,0,0.3);"></span><span class="sr-only">Cliente</span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

interface OrderLocationEvent {
  orderId: string
  latitude: number
  longitude: number
  accuracy?: number | null
  recordedAt: string
}

export interface DeliveryTrackingDialogProps {
  open: boolean
  orderId: string
  onOpenChange?: (open: boolean) => void
}

function formatLastUpdate(value?: string | null) {
  if (!value) return 'Sem atualizações'
  const date = parseISO(value)
  if (!isValid(date)) return value
  return format(date, "dd/MM/yyyy 'às' HH:mm:ss", { locale: ptBR })
}

function MapUnavailableMessage() {
  return (
    <div
      role="status"
      className="flex h-72 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center"
    >
      <p className="text-sm font-medium">Não foi possível carregar o mapa.</p>
      <p className="text-sm text-muted-foreground">
        As informações de entrega continuam disponíveis acima.
      </p>
    </div>
  )
}

interface MapErrorBoundaryProps {
  children: ReactNode
}

interface MapErrorBoundaryState {
  hasError: boolean
}

class MapErrorBoundary extends Component<
  MapErrorBoundaryProps,
  MapErrorBoundaryState
> {
  state: MapErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): MapErrorBoundaryState {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return <MapUnavailableMessage />
    }

    return this.props.children
  }
}

interface TrackingMapProps {
  deliveryLocation: OrderTrackingLocation | null
  customerLocation: CustomerLocation | null
  trajectory: OrderTrackingPoint[]
}

function TrackingMap({
  deliveryLocation,
  customerLocation,
  trajectory,
}: TrackingMapProps) {
  const [hasTileError, setHasTileError] = useState(false)

  const deliveryPosition: [number, number] | null = deliveryLocation
    ? [deliveryLocation.latitude, deliveryLocation.longitude]
    : null
  const customerPosition: [number, number] | null = customerLocation
    ? [customerLocation.latitude, customerLocation.longitude]
    : null
  const trajectoryPositions: [number, number][] = trajectory.map((point) => [
    point.latitude,
    point.longitude,
  ])

  const positions: [number, number][] = [
    ...trajectoryPositions,
    ...(deliveryPosition ? [deliveryPosition] : []),
    ...(customerPosition ? [customerPosition] : []),
  ]

  if (hasTileError) {
    return <MapUnavailableMessage />
  }

  if (positions.length === 0) {
    return null
  }

  const bounds = positions.length > 1 ? positions : undefined
  const center = positions[0] ?? DEFAULT_CENTER

  return (
    <MapErrorBoundary>
      <div
        role="region"
        aria-label="Mapa de rastreamento do pedido"
        className="h-72 w-full overflow-hidden rounded-md border"
      >
        <MapContainer
          {...(bounds
            ? {
                bounds,
                boundsOptions: {
                  maxZoom: 16,
                  padding: [24, 24] as [number, number],
                },
              }
            : { center, zoom: 15 })}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            eventHandlers={{
              tileerror: () => setHasTileError(true),
            }}
          />
          {trajectoryPositions.length > 0 && (
            <Polyline
              positions={trajectoryPositions}
              pathOptions={{ color: '#e11d48', weight: 4 }}
            />
          )}
          {customerPosition && (
            <Marker
              position={customerPosition}
              icon={CUSTOMER_MARKER_ICON}
              title="Cliente"
              alt="Cliente"
            />
          )}
          {deliveryPosition && (
            <Marker
              position={deliveryPosition}
              icon={DELIVERY_MARKER_ICON}
              title="Entregador"
              alt="Entregador"
            />
          )}
        </MapContainer>
      </div>
    </MapErrorBoundary>
  )
}

export function DeliveryTrackingDialog({
  open,
  orderId,
  onOpenChange,
}: DeliveryTrackingDialogProps) {
  const queryClient = useQueryClient()
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['order-tracking', orderId],
    queryFn: () => getOrderTracking(orderId),
    enabled: open && Boolean(orderId),
  })

  useEffect(() => {
    if (!open || !orderId) return
    if (!data?.trackingEnabled) return
    if (typeof EventSource === 'undefined') return

    let eventSource: EventSource
    try {
      eventSource = new EventSource(`${env.VITE_API_URL}/events`, {
        withCredentials: true,
      })
    } catch {
      return
    }

    const handleLocation = (event: Event) => {
      try {
        const payload = JSON.parse(
          (event as MessageEvent).data,
        ) as OrderLocationEvent

        if (payload.orderId !== orderId) return
        if (
          !Number.isFinite(payload.latitude) ||
          !Number.isFinite(payload.longitude) ||
          typeof payload.recordedAt !== 'string' ||
          !payload.recordedAt
        ) {
          return
        }

        queryClient.setQueryData<GetOrderTrackingResponse>(
          ['order-tracking', orderId],
          (current) => {
            if (!current || !current.trackingEnabled) return current

            const existingRecordedAt = current.deliveryLocation?.recordedAt
            if (existingRecordedAt && payload.recordedAt < existingRecordedAt) {
              return current
            }

            const point: OrderTrackingPoint = {
              latitude: payload.latitude,
              longitude: payload.longitude,
              recordedAt: payload.recordedAt,
            }
            const alreadyRecorded = current.trajectory.some(
              (item) => item.recordedAt === point.recordedAt,
            )

            const nextTrajectory = alreadyRecorded
              ? current.trajectory
              : [...current.trajectory, point].sort((a, b) =>
                  a.recordedAt < b.recordedAt
                    ? -1
                    : a.recordedAt > b.recordedAt
                      ? 1
                      : 0,
                )

            return {
              ...current,
              deliveryLocation: {
                latitude: payload.latitude,
                longitude: payload.longitude,
                accuracy: payload.accuracy ?? null,
                recordedAt: payload.recordedAt,
              },
              trajectory: nextTrajectory,
            }
          },
        )
      } catch {
        // ignore malformed events
      }
    }

    eventSource.addEventListener('order.location', handleLocation)

    return () => {
      eventSource.removeEventListener('order.location', handleLocation)
      eventSource.close()
    }
  }, [open, orderId, queryClient, data?.trackingEnabled])

  const hasMapPositions = Boolean(
    data?.deliveryLocation ||
    data?.customerLocation ||
    (data?.trajectory.length ?? 0) > 0,
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange ?? (() => {})}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Rastreamento do pedido</DialogTitle>
          <DialogDescription>
            Acompanhe a entrega do pedido {orderId} em tempo real.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-72 w-full" />
            <p className="text-sm text-muted-foreground">
              Carregando rastreamento...
            </p>
          </div>
        ) : isError ? (
          <div
            role="alert"
            className="flex h-40 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center"
          >
            <p className="text-sm text-muted-foreground">
              Não foi possível carregar o rastreamento.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              Tentar novamente
            </Button>
          </div>
        ) : data ? (
          data.trackingEnabled ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2 rounded-md border p-3 text-sm sm:grid-cols-2">
                <p>
                  ETA (estimativa):{' '}
                  {data.etaMinutes !== null
                    ? `${data.etaMinutes} min`
                    : 'Indisponível'}
                </p>
                <p className="break-words">
                  Última atualização:{' '}
                  {formatLastUpdate(data.deliveryLocation?.recordedAt)}
                </p>
              </div>

              {!hasMapPositions ? (
                <div
                  role="status"
                  className="flex h-40 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center"
                >
                  <p className="text-sm font-medium">
                    Ainda não há coordenadas de rastreamento para este pedido.
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Aguardando o envio de localização pelo entregador.
                  </p>
                </div>
              ) : (
                <>
                  <TrackingMap
                    key={orderId}
                    deliveryLocation={data.deliveryLocation}
                    customerLocation={data.customerLocation}
                    trajectory={data.trajectory}
                  />
                  {!data.deliveryLocation && (
                    <p role="status" className="text-sm text-muted-foreground">
                      Aguardando localização do entregador...
                    </p>
                  )}
                  {!data.customerLocation && data.deliveryLocation && (
                    <p className="text-sm text-muted-foreground">
                      Endereço do cliente sem coordenadas; ETA indisponível.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <div
              role="status"
              className="flex h-40 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center"
            >
              <p className="text-sm font-medium">
                Rastreamento desativado para este restaurante.
              </p>
              <p className="text-sm text-muted-foreground">
                Ative o rastreamento em “Perfil da loja” para acompanhar o
                entregador.
              </p>
            </div>
          )
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
