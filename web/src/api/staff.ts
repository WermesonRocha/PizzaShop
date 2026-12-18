import { api } from '@/lib/axios'

export async function inviteStaff(input: {
  email: string
  role: 'manager' | 'kitchen' | 'delivery'
}) {
  await api.post('/staff/invites', input)
}
