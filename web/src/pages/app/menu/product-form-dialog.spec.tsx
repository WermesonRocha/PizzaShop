import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'

import { ProductFormDialog } from './product-form-dialog'

describe('ProductFormDialog', () => {
  it('should render trigger', () => {
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <ProductFormDialog
          trigger={<button type="button">Adicionar produto</button>}
        />
      </QueryClientProvider>,
    )

    expect(
      screen.getByRole('button', { name: 'Adicionar produto' }),
    ).toBeInTheDocument()
  })
})
