import { api } from '@/lib/axios'

export type UpdateOpeningHour = {
  dayOfWeek: number
  openTime: string
  closeTime: string
  closed: boolean
}

export type UpdateOpeningHoursInput = {
  isManuallyClosed?: boolean
  hours: UpdateOpeningHour[]
}

export async function updateOpeningHours(
  input: UpdateOpeningHoursInput,
): Promise<void> {
  await api.put('/opening-hours', input)
}
