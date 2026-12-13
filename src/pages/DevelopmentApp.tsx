import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { AppShell, type PageKey } from '../components/AppShell'
import { ModulePage } from './ModulePage'
import { OverviewPage } from './OverviewPage'
import { textClass } from '../ui/textClass'
import styles from './DevelopmentApp.module.css'

const UiCatalogPage = lazy(() => import('./UiCatalogPage').then(({ UiCatalogPage }) => ({ default: UiCatalogPage })))
const MockApp = lazy(() => import('./MockApp').then(({ MockApp }) => ({ default: MockApp })))

// This module is imported only in development; production cannot load the demo routes.
export default function DevelopmentApp({ mode, onModeChange, route }: { mode: 'light' | 'dark'; onModeChange: () => void; route: string }) {
  const [path, query = ''] = route.split('?')
  const [page, setPage] = useState<PageKey>(() => path === 'foundation/catalog' ? 'catalog' : 'overview')
  // The catalog's samples, such as the composer's mention lookup and the avatar, read GitLab through React Query.
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  const loading = <div className={styles.loading} role="status"><p className={textClass('lead')}>画面を読み込み中…</p></div>
  if (route.startsWith('mock')) {
    return <Suspense fallback={loading}><MockApp mode={mode} onModeChange={onModeChange} onBackToFoundation={() => { window.location.hash = '#foundation' }} /></Suspense>
  }
  return <QueryClientProvider client={queryClient}><AppShell mode={mode} onModeChange={onModeChange} onPageChange={setPage} page={page}>
    {page === 'overview' ? <OverviewPage onPageChange={setPage} /> : null}
    {page === 'merge-requests' || page === 'issues' || page === 'pipelines' ? <ModulePage module={page} /> : null}
    {page === 'catalog' ? <Suspense fallback={loading}><UiCatalogPage mode={mode} section={new URLSearchParams(query).get('section') ?? undefined} /></Suspense> : null}
  </AppShell></QueryClientProvider>
}
