import { api } from '@/lib/axios'

export interface UpdateSchedulingSettingsBody {
  enabled?: boolean
  capacityPerWindow?: number
}

export async function updateSchedulingSettings({
  enabled,
  capacityPerWindow,
}: UpdateSchedulingSettingsBody): Promise<void> {
  await api.patch('/managed-restaurant/scheduling', {
    enabled,
    capacityPerWindow,
  })
}
