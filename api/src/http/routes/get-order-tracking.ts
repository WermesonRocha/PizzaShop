import { and, asc, eq } from 'drizzle-orm'
import Elysia, { t } from 'elysia'
import { db } from '@/db/connection'
import { deliveryLocations, orders, restaurants } from '@/db/schema'
import { authentication } from '../authentication'
import { requireRole } from '../authorization'
import { NotFoundError } from './errors/not-found-error'

const GEOCODING_TIMEOUT_MS = 2500
const ROUTE_TIMEOUT_MS = 2500
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const OSRM_ROUTE_URL = 'https://router.project-osrm.org/route/v1/driving'

export const AVERAGE_SPEED_KMH = 20

export interface GeoPoint {
  latitude: number
  longitude: number
}

const geocodingCache = new Map<string, GeoPoint>()

export function clearGeocodingCache() {
  geocodingCache.clear()
}

function normalizeAddress(address: string) {
  return address.trim().toLowerCase().replace(/\s+/g, ' ')
}

function parseCoordinate(value: unknown): number | null {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN

  return Number.isFinite(parsed) ? parsed : null
}

export async function geocodeAddress(
  address: string,
): Promise<GeoPoint | null> {
  const normalizedAddress = normalizeAddress(address)

  if (!normalizedAddress) {
    return null
  }

  const cached = geocodingCache.get(normalizedAddress)
  if (cached) {
    return cached
  }

  const url = new URL(NOMINATIM_URL)
  url.searchParams.set('format', 'json')
  url.searchParams.set('limit', '1')
  url.searchParams.set('q', address.trim())

  try {
    const response = await fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PizzaShop/1.0 (delivery tracking)',
      },
      signal: AbortSignal.timeout(GEOCODING_TIMEOUT_MS),
    })

    if (!response.ok) {
      return null
    }

    const data = (await response.json()) as unknown
    if (!Array.isArray(data) || data.length === 0) {
      return null
    }

    const first = data[0] as { lat?: unknown; lon?: unknown }
    const latitude = parseCoordinate(first?.lat)
    const longitude = parseCoordinate(first?.lon)

    if (
      latitude === null ||
      longitude === null ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return null
    }

    const point = { latitude, longitude }
    geocodingCache.set(normalizedAddress, point)

    return point
  } catch {
    return null
  }
}

export function haversineDistanceKm(from: GeoPoint, to: GeoPoint): number {
  const earthRadiusKm = 6371
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180

  const latitudeDelta = toRadians(to.latitude - from.latitude)
  const longitudeDelta = toRadians(to.longitude - from.longitude)
  const fromLatitude = toRadians(from.latitude)
  const toLatitude = toRadians(to.latitude)

  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return earthRadiusKm * c
}

function roundEtaMinutes(minutes: number) {
  if (minutes <= 0) {
    return 0
  }

  return Math.max(1, Math.round(minutes))
}

export async function calculateEtaMinutes(
  from: GeoPoint,
  to: GeoPoint,
): Promise<number> {
  const routeUrl = `${OSRM_ROUTE_URL}/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=false`

  try {
    const response = await fetch(routeUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(ROUTE_TIMEOUT_MS),
    })

    if (response.ok) {
      const data = (await response.json()) as {
        routes?: Array<{ duration?: unknown }>
      }
      const duration = data.routes?.[0]?.duration

      if (
        typeof duration === 'number' &&
        Number.isFinite(duration) &&
        duration >= 0
      ) {
        return roundEtaMinutes(duration / 60)
      }
    }
  } catch {
    // Best-effort route lookup: fall back to Haversine below.
  }

  const distanceKm = haversineDistanceKm(from, to)
  const minutes = (distanceKm / AVERAGE_SPEED_KMH) * 60

  return roundEtaMinutes(minutes)
}

export const getOrderTracking = new Elysia()
  .use(authentication)
  .onError(({ code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { code: 'VALIDATION' }
    }
  })
  .get(
    '/orders/:id/tracking',
    async ({ params, getCurrentUser, getRestaurantId }) => {
      const { role } = await getCurrentUser()
      requireRole(role, 'admin', 'manager', 'kitchen', 'delivery')

      const restaurantId = await getRestaurantId()

      const order = await db.query.orders.findFirst({
        where(fields, { eq, and }) {
          return and(
            eq(fields.id, params.id),
            eq(fields.restaurantId, restaurantId),
          )
        },
      })

      if (!order) {
        throw new NotFoundError('Order not found.')
      }

      const [restaurant] = await db
        .select({ trackingEnabled: restaurants.trackingEnabled })
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))

      const trackingEnabled = restaurant?.trackingEnabled ?? false

      let customerLocation: GeoPoint | null = null

      if (order.deliveryLatitude !== null && order.deliveryLongitude !== null) {
        customerLocation = {
          latitude: order.deliveryLatitude,
          longitude: order.deliveryLongitude,
        }
      }

      if (trackingEnabled && !customerLocation && order.deliveryAddress) {
        const geocoded = await geocodeAddress(order.deliveryAddress)

        if (geocoded) {
          customerLocation = geocoded

          await db
            .update(orders)
            .set({
              deliveryLatitude: geocoded.latitude,
              deliveryLongitude: geocoded.longitude,
            })
            .where(
              and(
                eq(orders.id, order.id),
                eq(orders.restaurantId, restaurantId),
              ),
            )
        }
      }

      if (!trackingEnabled) {
        return {
          orderId: order.id,
          status: order.status,
          trackingEnabled: false,
          deliveryLocation: null,
          customerLocation,
          trajectory: [],
          etaMinutes: null,
        }
      }

      const points = await db
        .select({
          latitude: deliveryLocations.latitude,
          longitude: deliveryLocations.longitude,
          accuracy: deliveryLocations.accuracy,
          recordedAt: deliveryLocations.recordedAt,
        })
        .from(deliveryLocations)
        .where(eq(deliveryLocations.orderId, order.id))
        .orderBy(asc(deliveryLocations.recordedAt), asc(deliveryLocations.id))

      const trajectory = points.map(({ latitude, longitude, recordedAt }) => ({
        latitude,
        longitude,
        recordedAt,
      }))

      const latestPoint = points.length > 0 ? points[points.length - 1] : null

      const deliveryLocation = latestPoint
        ? {
            latitude: latestPoint.latitude,
            longitude: latestPoint.longitude,
            accuracy: latestPoint.accuracy,
            recordedAt: latestPoint.recordedAt,
          }
        : null

      const etaMinutes =
        latestPoint && customerLocation
          ? await calculateEtaMinutes(
              {
                latitude: latestPoint.latitude,
                longitude: latestPoint.longitude,
              },
              customerLocation,
            )
          : null

      return {
        orderId: order.id,
        status: order.status,
        trackingEnabled: true,
        deliveryLocation,
        customerLocation,
        trajectory,
        etaMinutes,
      }
    },
    {
      params: t.Object({
        id: t.String(),
      }),
    },
  )
