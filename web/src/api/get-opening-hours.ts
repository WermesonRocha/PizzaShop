import { api } from '@/lib/axios'

export type OpeningHour = {
  dayOfWeek: number
  openTime: string
  closeTime: string
  closed: boolean
}

export type GetOpeningHoursResponse = {
  isManuallyClosed: boolean
  status: 'open' | 'closed'
  hours: OpeningHour[]
}

export async function getOpeningHours(): Promise<GetOpeningHoursResponse> {
  const { data } = await api.get<GetOpeningHoursResponse>('/opening-hours')
  return data
}
