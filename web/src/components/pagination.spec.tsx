import { render, screen } from '@testing-library/react'

import { Pagination } from './pagination'

describe('Pagination', () => {
  it('should render singular item label when totalCount is 1', () => {
    render(
      <Pagination
        onPageChange={() => undefined}
        pageIndex={0}
        perPage={10}
        totalCount={1}
      />,
    )

    expect(screen.getByText('Total de 1 item')).toBeInTheDocument()
  })

  it('should render plural item label when totalCount is greater than 1', () => {
    render(
      <Pagination
        onPageChange={() => undefined}
        pageIndex={0}
        perPage={10}
        totalCount={5}
      />,
    )

    expect(screen.getByText('Total de 5 itens')).toBeInTheDocument()
  })
})
