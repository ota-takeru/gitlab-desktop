import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import DarkModeOutlinedIcon from '../ui/icons/DarkModeOutlined'
import LightModeOutlinedIcon from '../ui/icons/LightModeOutlined'
import { IconButton } from '../ui/IconButton'
import { useT } from '../i18n/useT'
import { textClass } from '../ui/textClass'
import styles from './DevelopmentApp.module.css'

const UiCatalogPage = lazy(() => import('./UiCatalogPage').then(({ UiCatalogPage }) => ({ default: UiCatalogPage })))

// This module is imported only in development; production cannot load the UI catalog.
export default function DevelopmentApp({ mode, onModeChange, route }: { mode: 'light' | 'dark'; onModeChange: () => void; route: string }) {
  const t = useT()
  const query = route.split('?')[1] ?? ''
  // The catalog's samples, such as the composer's mention lookup and the avatar, read GitLab through React Query.
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  const loading = <div className={styles.loading} role="status"><p className={textClass('lead')}>画面を読み込み中…</p></div>
  return <QueryClientProvider client={queryClient}><main className={styles.main}>
    <IconButton className={styles.themeToggle} label={mode === 'dark' ? t('common.shell.switchToLight') : t('common.shell.switchToDark')} onClick={onModeChange} tooltip>
      {mode === 'dark' ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
    </IconButton>
    <Suspense fallback={loading}><UiCatalogPage mode={mode} section={new URLSearchParams(query).get('section') ?? undefined} /></Suspense>
  </main></QueryClientProvider>
}
