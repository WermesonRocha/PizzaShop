import { api } from '@/lib/axios'

export interface UpdateProfileBody {
  autoPrintOnApprove?: boolean
  description: string | null
  name: string
}

export async function updateProfile({
  autoPrintOnApprove,
  description,
  name,
}: UpdateProfileBody) {
  await api.put('/profile', { autoPrintOnApprove, description, name })
}
