import { api } from '@/lib/axios'

export interface SchedulingAvailabilityWindow {
  start: string
  end: string
  capacity: number
  booked: number
  available: number
}

export interface GetSchedulingAvailabilityResponse {
  enabled: boolean
  windows: SchedulingAvailabilityWindow[]
}

interface GetSchedulingAvailabilityProps {
  restaurantId: string
  date: string
}

export async function getSchedulingAvailability({
  restaurantId,
  date,
}: GetSchedulingAvailabilityProps) {
  const { data } = await api.get<GetSchedulingAvailabilityResponse>(
    `/restaurants/${restaurantId}/scheduling-availability`,
    { params: { date } },
  )
  return data
}
