import { api } from '@/lib/axios'

export interface UpdateTrackingSettingsBody {
  enabled: boolean
}

export async function updateTrackingSettings({
  enabled,
}: UpdateTrackingSettingsBody): Promise<void> {
  await api.patch('/managed-restaurant/tracking', { enabled })
}
