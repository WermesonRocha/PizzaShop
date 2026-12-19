import type { Evaluation, EvaluationStatus } from '@/api/get-evaluations'
import { api } from '@/lib/axios'

export interface UpdateEvaluationBody {
  id: string
  response?: string | null
  status?: EvaluationStatus
  featured?: boolean
}

type UpdateEvaluationPayload = Omit<UpdateEvaluationBody, 'id'>

export async function updateEvaluation({
  id,
  response,
  status,
  featured,
}: UpdateEvaluationBody): Promise<Evaluation> {
  const body: UpdateEvaluationPayload = {}

  if (response !== undefined) {
    body.response = response
  }

  if (status !== undefined) {
    body.status = status
  }

  if (featured !== undefined) {
    body.featured = featured
  }

  const { data } = await api.patch<Evaluation>(
    `/evaluations/${encodeURIComponent(id)}`,
    body,
  )

  return data
}
