import { api } from '@/lib/axios'

export type EvaluationStatus = 'published' | 'hidden'

export type Evaluation = {
  id: string
  customerId: string | null
  restaurantId: string | null
  rate: number
  comment: string | null
  createdAt: string | null
  response: string | null
  respondedAt: string | null
  status: EvaluationStatus
  featured: boolean
  updatedAt: string
  customerName: string | null
}

export interface GetEvaluationsQuery {
  pageIndex?: number
  status?: EvaluationStatus
}

export interface GetEvaluationsResponse {
  evaluations: Evaluation[]
  meta: {
    pageIndex: number
    perPage: number
    totalCount: number
    totalEvaluations: number
    averageRating: number
    respondedCount: number
  }
}

export async function getEvaluations({
  pageIndex,
  status,
}: GetEvaluationsQuery = {}): Promise<GetEvaluationsResponse> {
  const params: { pageIndex: number; status?: EvaluationStatus } = {
    pageIndex: pageIndex ?? 0,
  }

  if (status !== undefined) {
    params.status = status
  }

  const { data } = await api.get<GetEvaluationsResponse>('/evaluations', {
    params,
  })

  return data
}
