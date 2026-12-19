import { api } from '@/lib/axios'

export type ReportsSummary = {
  averageTicket: number
  canceledOrders: number
  orders: number
  receipt: number
}

export async function getReportsSummary(params: {
  from: string
  to: string
}): Promise<ReportsSummary> {
  const { data } = await api.get<ReportsSummary>('/reports/summary', { params })
  return data
}
