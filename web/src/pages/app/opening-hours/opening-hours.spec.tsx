import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'

import { OpeningHours } from './opening-hours'

describe('OpeningHours', () => {
  it('should render without crashing', () => {
    const queryClient = new QueryClient()
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <OpeningHours />
      </QueryClientProvider>,
    )

    expect(container).toBeInTheDocument()
  })
})
