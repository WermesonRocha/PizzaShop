import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  Evaluation,
  GetEvaluationsQuery,
  GetEvaluationsResponse,
} from '@/api/get-evaluations'
import { getEvaluations } from '@/api/get-evaluations'
import { updateEvaluation } from '@/api/update-evaluation'

import { Evaluations } from './evaluations'

const { toastErrorMock, toastSuccessMock } = vi.hoisted(() => ({
  toastErrorMock: vi.fn(),
  toastSuccessMock: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    error: toastErrorMock,
    success: toastSuccessMock,
  },
}))

vi.mock('@/api/get-evaluations', () => ({
  getEvaluations: vi.fn(),
}))

vi.mock('@/api/update-evaluation', () => ({
  updateEvaluation: vi.fn(),
}))

const getEvaluationsMock = vi.mocked(getEvaluations)
const updateEvaluationMock = vi.mocked(updateEvaluation)

function makeEvaluation(overrides: Partial<Evaluation> = {}): Evaluation {
  return {
    id: 'eval-1',
    customerId: 'customer-1',
    restaurantId: 'restaurant-1',
    rate: 5,
    comment: 'Pizza maravilhosa',
    createdAt: '2026-12-18T12:00:00',
    response: null,
    respondedAt: null,
    status: 'published',
    featured: false,
    updatedAt: '2026-12-18T12:00:00',
    customerName: 'Ana',
    ...overrides,
  }
}

function makeEvaluationsResponse({
  evaluations = [makeEvaluation()],
  meta = {},
}: {
  evaluations?: Evaluation[]
  meta?: Partial<GetEvaluationsResponse['meta']>
} = {}): GetEvaluationsResponse {
  return {
    evaluations,
    meta: {
      pageIndex: 0,
      perPage: 10,
      totalCount: evaluations.length,
      totalEvaluations: evaluations.length,
      averageRating: 4.5,
      respondedCount: 0,
      ...meta,
    },
  }
}

function LocationProbe() {
  const location = useLocation()

  return <div data-testid="location-search">{location.search}</div>
}

function renderEvaluations(initialEntry = '/evaluations') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })

  const view = render(
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Evaluations />
          <LocationProbe />
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>,
  )

  return { queryClient, ...view }
}

function getLocationParams() {
  return new URLSearchParams(
    screen.getByTestId('location-search').textContent ?? '',
  )
}

function getSummaryCard(label: string) {
  const title = screen.getByRole('heading', { level: 3, name: label })
  const card = title.parentElement?.parentElement

  if (!card) {
    throw new Error(`Summary card "${label}" not found`)
  }

  return card
}

beforeEach(() => {
  vi.resetAllMocks()
  getEvaluationsMock.mockResolvedValue(makeEvaluationsResponse())
  updateEvaluationMock.mockResolvedValue(makeEvaluation())
})

describe('Evaluations', () => {
  it('renders title, global summary cards and evaluation details', async () => {
    getEvaluationsMock.mockResolvedValue(
      makeEvaluationsResponse({
        evaluations: [
          makeEvaluation({
            id: 'eval-1',
            customerName: 'Ana',
            rate: 4,
            comment: 'Pizza excelente',
            response: 'Obrigado pela avaliação!',
            respondedAt: '2026-12-19T12:00:00',
            createdAt: '2026-12-18T12:00:00',
            status: 'published',
            featured: true,
          }),
          makeEvaluation({
            id: 'eval-2',
            customerName: 'Bia',
            rate: 5,
            comment: null,
            createdAt: '2026-12-17T12:00:00',
            status: 'hidden',
            featured: false,
          }),
        ],
        meta: {
          totalCount: 12,
          totalEvaluations: 7,
          averageRating: 4.5,
          respondedCount: 3,
        },
      }),
    )

    renderEvaluations()

    expect(
      screen.getByRole('heading', { level: 1, name: 'Avaliações' }),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Ana' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Bia' }),
    ).toBeInTheDocument()

    expect(
      within(getSummaryCard('Média')).getByText('4,5 / 5'),
    ).toBeInTheDocument()
    const totalCard = getSummaryCard('Total')
    expect(within(totalCard).getByText('7')).toBeInTheDocument()
    expect(within(totalCard).queryByText('12')).not.toBeInTheDocument()
    expect(
      within(getSummaryCard('Respondidas')).getByText('3'),
    ).toBeInTheDocument()

    expect(getEvaluationsMock).toHaveBeenCalledWith({
      pageIndex: 0,
      status: undefined,
    })

    expect(screen.getByRole('img', { name: 'Nota 4 de 5' })).toBeInTheDocument()
    expect(screen.getByText('Pizza excelente')).toBeInTheDocument()
    expect(screen.getByText('Sua resposta')).toBeInTheDocument()
    expect(screen.getByText('Obrigado pela avaliação!')).toBeInTheDocument()
    expect(screen.getByText('18 de dez de 2026')).toBeInTheDocument()
    expect(screen.getByText('19 de dez de 2026')).toBeInTheDocument()
    expect(screen.getByText('Em destaque')).toBeInTheDocument()
    expect(screen.getByText('Oculta')).toBeInTheDocument()
    expect(screen.getByText('Total de 12 itens')).toBeInTheDocument()
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Editar resposta de Ana' }),
    ).toBeInTheDocument()
  })

  it('renders fallbacks for null customerName and createdAt', async () => {
    getEvaluationsMock.mockResolvedValue(
      makeEvaluationsResponse({
        evaluations: [
          makeEvaluation({
            customerName: null,
            createdAt: null,
            rate: 3,
            comment: null,
            response: null,
            status: 'hidden',
          }),
        ],
      }),
    )

    renderEvaluations()

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Cliente' }),
    ).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Nota 3 de 5' })).toBeInTheDocument()
    expect(screen.getByText('Oculta')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Responder avaliação de Cliente' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Destacar avaliação de Cliente' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Publicar avaliação de Cliente' }),
    ).toBeInTheDocument()
  })

  it('renders XSS payloads as text without creating img elements', async () => {
    const commentPayload = "<img src=x onerror=alert('comment')>"
    const responsePayload = "<img src=x onerror=alert('response')>"

    getEvaluationsMock.mockResolvedValue(
      makeEvaluationsResponse({
        evaluations: [
          makeEvaluation({
            comment: commentPayload,
            response: responsePayload,
            respondedAt: '2026-12-19T12:00:00',
          }),
        ],
      }),
    )

    const { container } = renderEvaluations()

    expect(await screen.findByText(commentPayload)).toBeInTheDocument()
    expect(screen.getByText(responsePayload)).toBeInTheDocument()
    expect(container.querySelectorAll('img')).toHaveLength(0)
  })

  describe('response dialog', () => {
    it('opens with prefilled response, saves trimmed payload, closes and invalidates', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [
            makeEvaluation({
              response: 'Resposta existente',
              respondedAt: '2026-12-19T12:00:00',
            }),
          ],
        }),
      )

      const { queryClient } = renderEvaluations()
      const invalidateQueriesSpy = vi.spyOn(queryClient, 'invalidateQueries')

      await screen.findByText('Resposta existente')
      fireEvent.click(
        screen.getByRole('button', { name: 'Editar resposta de Ana' }),
      )

      const dialog = screen.getByRole('dialog')
      expect(
        within(dialog).getByRole('heading', { name: 'Editar resposta' }),
      ).toBeInTheDocument()

      const textarea = within(dialog).getByLabelText('Resposta')
      expect(textarea).toHaveValue('Resposta existente')
      expect(textarea).toHaveAttribute('maxlength', '500')
      expect(within(dialog).getByText('18/500')).toBeInTheDocument()
      expect(
        within(dialog).getByRole('button', { name: 'Remover resposta' }),
      ).toBeInTheDocument()

      fireEvent.change(textarea, {
        target: { value: '  Resposta atualizada  ' },
      })
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Salvar resposta' }),
      )

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-1',
          response: 'Resposta atualizada',
        }),
      )
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(toastSuccessMock).toHaveBeenCalledWith('Resposta salva!')
      expect(invalidateQueriesSpy).toHaveBeenCalledWith({
        queryKey: ['evaluations'],
      })
      await waitFor(() => expect(getEvaluationsMock).toHaveBeenCalledTimes(2))
    })

    it('keeps save disabled for empty or whitespace-only responses and sends trimmed text', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [makeEvaluation({ response: null })],
        }),
      )

      renderEvaluations()
      await screen.findByRole('heading', { level: 2, name: 'Ana' })

      fireEvent.click(
        screen.getByRole('button', { name: 'Responder avaliação de Ana' }),
      )

      const dialog = screen.getByRole('dialog')
      expect(
        within(dialog).getByRole('heading', { name: 'Responder avaliação' }),
      ).toBeInTheDocument()
      expect(
        within(dialog).queryByRole('button', { name: 'Remover resposta' }),
      ).not.toBeInTheDocument()

      const textarea = within(dialog).getByLabelText('Resposta')
      const saveButton = within(dialog).getByRole('button', {
        name: 'Salvar resposta',
      })

      expect(textarea).toHaveValue('')
      expect(within(dialog).getByText('0/500')).toBeInTheDocument()
      expect(saveButton).toBeDisabled()

      fireEvent.change(textarea, { target: { value: '   ' } })
      expect(saveButton).toBeDisabled()
      fireEvent.click(saveButton)
      expect(updateEvaluationMock).not.toHaveBeenCalled()

      fireEvent.change(textarea, { target: { value: '  Nova resposta  ' } })
      expect(saveButton).toBeEnabled()
      fireEvent.click(saveButton)

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-1',
          response: 'Nova resposta',
        }),
      )
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
    })

    it('removes an existing response with response null', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [
            makeEvaluation({
              response: 'Resposta existente',
              respondedAt: '2026-12-19T12:00:00',
            }),
          ],
        }),
      )

      renderEvaluations()
      await screen.findByText('Resposta existente')
      fireEvent.click(
        screen.getByRole('button', { name: 'Editar resposta de Ana' }),
      )

      const dialog = screen.getByRole('dialog')
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Remover resposta' }),
      )

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-1',
          response: null,
        }),
      )
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(toastSuccessMock).toHaveBeenCalledWith('Resposta removida!')
    })

    it('keeps dialog open and shows generic toast on update error', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [makeEvaluation({ response: null })],
        }),
      )
      updateEvaluationMock.mockRejectedValueOnce(new Error('erro interno'))

      renderEvaluations()
      await screen.findByRole('heading', { level: 2, name: 'Ana' })
      fireEvent.click(
        screen.getByRole('button', { name: 'Responder avaliação de Ana' }),
      )

      const dialog = screen.getByRole('dialog')
      const textarea = within(dialog).getByLabelText('Resposta')
      fireEvent.change(textarea, { target: { value: 'Minha resposta' } })
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Salvar resposta' }),
      )

      await waitFor(() =>
        expect(toastErrorMock).toHaveBeenCalledWith(
          'Não foi possível salvar a resposta.',
        ),
      )
      expect(toastErrorMock).not.toHaveBeenCalledWith('erro interno')
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(
        within(screen.getByRole('dialog')).getByLabelText('Resposta'),
      ).toHaveValue('Minha resposta')
      expect(toastSuccessMock).not.toHaveBeenCalled()
    })

    it('resets dialog state when closing and opening another card', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [
            makeEvaluation({
              id: 'eval-1',
              customerName: 'Ana',
              response: 'Resposta da Ana',
              respondedAt: '2026-12-19T12:00:00',
            }),
            makeEvaluation({
              id: 'eval-2',
              customerName: 'Bia',
              response: null,
            }),
          ],
        }),
      )

      renderEvaluations()
      await screen.findByRole('heading', { level: 2, name: 'Ana' })

      fireEvent.click(
        screen.getByRole('button', { name: 'Editar resposta de Ana' }),
      )
      let dialog = screen.getByRole('dialog')
      const anaTextarea = within(dialog).getByLabelText('Resposta')
      expect(anaTextarea).toHaveValue('Resposta da Ana')

      fireEvent.change(anaTextarea, { target: { value: 'Texto não salvo' } })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(updateEvaluationMock).not.toHaveBeenCalled()

      fireEvent.click(
        screen.getByRole('button', { name: 'Responder avaliação de Bia' }),
      )
      dialog = await screen.findByRole('dialog')
      expect(
        within(dialog).getByRole('heading', { name: 'Responder avaliação' }),
      ).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Resposta')).toHaveValue('')
      expect(
        within(dialog).queryByRole('button', { name: 'Remover resposta' }),
      ).not.toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )

      fireEvent.click(
        screen.getByRole('button', { name: 'Editar resposta de Ana' }),
      )
      dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByLabelText('Resposta')).toHaveValue(
        'Resposta da Ana',
      )
    })
  })

  describe('moderation and featured actions', () => {
    it('hides a published evaluation', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [makeEvaluation({ id: 'eval-1' })],
        }),
      )

      renderEvaluations()
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Ocultar avaliação de Ana',
        }),
      )

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-1',
          status: 'hidden',
        }),
      )
      await waitFor(() =>
        expect(toastSuccessMock).toHaveBeenCalledWith('Avaliação ocultada!'),
      )
    })

    it('publishes a hidden evaluation', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [
            makeEvaluation({
              id: 'eval-2',
              customerName: 'Bia',
              status: 'hidden',
            }),
          ],
        }),
      )

      renderEvaluations()
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Publicar avaliação de Bia',
        }),
      )

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-2',
          status: 'published',
        }),
      )
      await waitFor(() =>
        expect(toastSuccessMock).toHaveBeenCalledWith('Avaliação publicada!'),
      )
    })

    it('features an evaluation', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [
            makeEvaluation({
              id: 'eval-1',
              featured: false,
            }),
          ],
        }),
      )

      renderEvaluations()
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Destacar avaliação de Ana',
        }),
      )

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-1',
          featured: true,
        }),
      )
      await waitFor(() =>
        expect(toastSuccessMock).toHaveBeenCalledWith('Avaliação destacada!'),
      )
    })

    it('removes featured status from an evaluation', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [
            makeEvaluation({
              id: 'eval-1',
              featured: true,
            }),
          ],
        }),
      )

      renderEvaluations()
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Remover destaque da avaliação de Ana',
        }),
      )

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-1',
          featured: false,
        }),
      )
      await waitFor(() =>
        expect(toastSuccessMock).toHaveBeenCalledWith('Destaque removido!'),
      )
    })
  })

  describe('URL state and async states', () => {
    it('falls back invalid page and status params to page 0 and all', async () => {
      renderEvaluations('/evaluations?page=abc&status=foo')

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Ana' }),
      ).toBeInTheDocument()
      expect(getEvaluationsMock).toHaveBeenCalledWith({
        pageIndex: 0,
        status: undefined,
      })
      expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })

    it('updates URL status and resets page when changing filter', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          meta: { totalCount: 30 },
        }),
      )

      renderEvaluations('/evaluations?page=3&status=all')
      await screen.findByRole('heading', { level: 2, name: 'Ana' })

      fireEvent.click(screen.getByRole('button', { name: 'Publicadas' }))

      await waitFor(() => {
        const params = getLocationParams()
        expect(params.get('status')).toBe('published')
        expect(params.get('page')).toBe('1')
      })
      await waitFor(() =>
        expect(getEvaluationsMock).toHaveBeenCalledWith({
          pageIndex: 0,
          status: 'published',
        }),
      )
    })

    it('updates page URL when navigating pagination', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          meta: { totalCount: 25 },
        }),
      )

      renderEvaluations()
      await screen.findByRole('heading', { level: 2, name: 'Ana' })
      expect(screen.getByText('Página 1 de 3')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))

      await waitFor(() => {
        expect(getLocationParams().get('page')).toBe('2')
      })
      await waitFor(() =>
        expect(getEvaluationsMock).toHaveBeenCalledWith({
          pageIndex: 1,
          status: undefined,
        }),
      )
      expect(screen.getByText('Página 2 de 3')).toBeInTheDocument()
    })

    it('clamps a page beyond the last page to the last valid page', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          meta: { totalCount: 25 },
        }),
      )

      renderEvaluations('/evaluations?page=99')

      await waitFor(() => {
        expect(getLocationParams().get('page')).toBe('3')
      })
      expect(
        await screen.findByRole('heading', { level: 2, name: 'Ana' }),
      ).toBeInTheDocument()
      await waitFor(() =>
        expect(getEvaluationsMock).toHaveBeenCalledWith({
          pageIndex: 2,
          status: undefined,
        }),
      )
    })

    it('clamps to page 1 when totalCount is zero and page is greater than 1', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [],
          meta: { totalCount: 0 },
        }),
      )

      renderEvaluations('/evaluations?page=4&status=hidden')

      await waitFor(() => {
        const params = getLocationParams()
        expect(params.get('page')).toBe('1')
        expect(params.get('status')).toBe('hidden')
      })
      expect(
        await screen.findByText(
          'Nenhuma avaliação encontrada para este filtro',
        ),
      ).toBeInTheDocument()
      await waitFor(() =>
        expect(getEvaluationsMock).toHaveBeenCalledWith({
          pageIndex: 0,
          status: 'hidden',
        }),
      )
    })

    it('clamps the page after hiding the last item of the filtered page', async () => {
      let pageTwoCalls = 0

      getEvaluationsMock.mockImplementation(
        (query: GetEvaluationsQuery = {}) => {
          if (query.pageIndex === 1 && query.status === 'published') {
            pageTwoCalls += 1

            if (pageTwoCalls === 1) {
              return Promise.resolve(
                makeEvaluationsResponse({
                  evaluations: [
                    makeEvaluation({
                      id: 'eval-11',
                      customerName: 'Ana',
                      createdAt: '2026-12-10T12:00:00',
                    }),
                  ],
                  meta: { totalCount: 11, pageIndex: 1 },
                }),
              )
            }

            return Promise.resolve(
              makeEvaluationsResponse({
                evaluations: [],
                meta: { totalCount: 10, pageIndex: 1 },
              }),
            )
          }

          if (query.pageIndex === 0 && query.status === 'published') {
            return Promise.resolve(
              makeEvaluationsResponse({
                evaluations: [
                  makeEvaluation({ id: 'eval-1', customerName: 'Bia' }),
                ],
                meta: { totalCount: 10, pageIndex: 0 },
              }),
            )
          }

          return Promise.resolve(makeEvaluationsResponse())
        },
      )

      updateEvaluationMock.mockResolvedValue(
        makeEvaluation({ id: 'eval-11', status: 'hidden' }),
      )

      renderEvaluations('/evaluations?page=2&status=published')
      await screen.findByRole('heading', { level: 2, name: 'Ana' })
      expect(screen.getByText('Página 2 de 2')).toBeInTheDocument()

      fireEvent.click(
        screen.getByRole('button', { name: 'Ocultar avaliação de Ana' }),
      )

      await waitFor(() =>
        expect(updateEvaluationMock).toHaveBeenCalledWith({
          id: 'eval-11',
          status: 'hidden',
        }),
      )
      await waitFor(() => {
        const params = getLocationParams()
        expect(params.get('page')).toBe('1')
        expect(params.get('status')).toBe('published')
      })
      await waitFor(() =>
        expect(getEvaluationsMock).toHaveBeenCalledWith({
          pageIndex: 0,
          status: 'published',
        }),
      )
    })

    it('shows loading skeletons while fetching', () => {
      getEvaluationsMock.mockReturnValue(
        new Promise<GetEvaluationsResponse>(() => undefined),
      )

      const { container } = renderEvaluations()

      expect(
        screen.getByRole('heading', { level: 1, name: 'Avaliações' }),
      ).toBeInTheDocument()
      expect(container.querySelectorAll('.animate-pulse')).toHaveLength(6)
    })

    it('shows error state and retries when clicking Tentar novamente', async () => {
      getEvaluationsMock.mockRejectedValueOnce(new Error('network error'))

      renderEvaluations()

      expect(
        await screen.findByText('Não foi possível carregar as avaliações.'),
      ).toBeInTheDocument()
      expect(getEvaluationsMock).toHaveBeenCalledTimes(1)

      fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

      await waitFor(() => expect(getEvaluationsMock).toHaveBeenCalledTimes(2))
      expect(
        await screen.findByRole('heading', { level: 2, name: 'Ana' }),
      ).toBeInTheDocument()
      expect(
        screen.queryByText('Não foi possível carregar as avaliações.'),
      ).not.toBeInTheDocument()
    })

    it('shows global empty state without clear filter button', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [],
          meta: {
            totalCount: 0,
            totalEvaluations: 0,
            averageRating: 0,
            respondedCount: 0,
          },
        }),
      )

      renderEvaluations()

      expect(
        await screen.findByText('Nenhuma avaliação recebida ainda.'),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Limpar filtro' }),
      ).not.toBeInTheDocument()
    })

    it('shows filtered empty state and clears filter', async () => {
      getEvaluationsMock.mockResolvedValue(
        makeEvaluationsResponse({
          evaluations: [],
          meta: { totalCount: 0, totalEvaluations: 0 },
        }),
      )

      renderEvaluations('/evaluations?status=hidden')

      expect(
        await screen.findByText(
          'Nenhuma avaliação encontrada para este filtro',
        ),
      ).toBeInTheDocument()
      expect(getEvaluationsMock).toHaveBeenCalledWith({
        pageIndex: 0,
        status: 'hidden',
      })

      fireEvent.click(screen.getByRole('button', { name: 'Limpar filtro' }))

      await waitFor(() => {
        const params = getLocationParams()
        expect(params.get('status')).toBe('all')
        expect(params.get('page')).toBe('1')
      })
      await waitFor(() =>
        expect(getEvaluationsMock).toHaveBeenCalledWith({
          pageIndex: 0,
          status: undefined,
        }),
      )
    })
  })
})
