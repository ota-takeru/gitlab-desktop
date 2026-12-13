import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'

/**
 * render with a query cache of its own (avatars, images and mention lookups are queries), kept across rerenders.
 * A `wrapper`, such as the key map's, goes inside the query cache.
 */
export function renderWithQueries(ui: ReactElement, options?: RenderOptions) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const Inner = options?.wrapper
  return render(ui, { ...options, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{Inner ? <Inner>{children}</Inner> : children}</QueryClientProvider> })
}
