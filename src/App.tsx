import { lazy, Suspense, useEffect, useState } from 'react'

import styles from './App.module.css'
import { ClientApp } from './features/ClientApp'
import { FeedbackProvider } from './components/Feedback'
import { SaveFailureNotice } from './features/shared/SaveFailureNotice'
import { readColorPreference, saveColorPreference, useSystemColorMode, type ColorPreference } from './features/colorMode'
import { useT } from './i18n/useT'
import { StatusText } from './ui/Text'

const DevelopmentApp = import.meta.env.DEV ? lazy(() => import('./pages/DevelopmentApp')) : null
const FixtureApp = import.meta.env.DEV ? lazy(() => import('./pages/FixtureApp')) : null
const GridOverlay = import.meta.env.DEV ? lazy(() => import('./components/GridOverlay').then((module) => ({ default: module.GridOverlay }))) : null

/** Development screens accept `theme=light|dark` (in the hash or the query) to open in a fixed theme without saving it. */
function routeThemeOverride(route: string): 'light' | 'dark' | null {
  if (!import.meta.env.DEV) return null
  const theme = new URLSearchParams(route.split('?')[1] ?? '').get('theme') ?? new URLSearchParams(window.location.search).get('theme')
  return theme === 'light' || theme === 'dark' ? theme : null
}

export default function App() {
  const [preference, setPreference] = useState<ColorPreference>(readColorPreference)
  const [routeOverride, setRouteOverride] = useState(() => routeThemeOverride(window.location.hash.replace(/^#/u, '')))
  const systemMode = useSystemColorMode()
  const mode = routeOverride ?? (preference === 'system' ? systemMode : preference)
  const [route, setRoute] = useState(() => window.location.hash.replace(/^#/u, ''))
  useEffect(() => {
    const handleHashChange = () => {
      const next = window.location.hash.replace(/^#/u, '')
      setRoute(next)
      const override = routeThemeOverride(next)
      if (override) setRouteOverride(override)
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])
  const developmentRoute = DevelopmentApp && (route.startsWith('mock') || route.startsWith('foundation'))
  // `?fixture=<state>` keeps the client's own hash routes working.
  const fixtureMode = FixtureApp && new URLSearchParams(window.location.search).has('fixture')
  // The token custom properties of src/ui/tokens.css follow this attribute (D6).
  useEffect(() => { document.documentElement.dataset.theme = mode }, [mode])
  const onColorPreferenceChange = (next: ColorPreference) => {
    saveColorPreference(next)
    setPreference(next)
    setRouteOverride(null)
  }
  const onModeChange = () => onColorPreferenceChange(mode === 'dark' ? 'light' : 'dark')
  return (
    <>
      <FeedbackProvider>
      {fixtureMode && FixtureApp ? (
        <Suspense fallback={<CatalogLoading />}>
          <FixtureApp mode={mode} onModeChange={onModeChange} />
        </Suspense>
      ) : developmentRoute && DevelopmentApp ? (
        <Suspense fallback={<CatalogLoading />}>
          <DevelopmentApp mode={mode} onModeChange={onModeChange} route={route} />
        </Suspense>
      ) : <ClientApp colorPreference={preference} onColorPreferenceChange={onColorPreferenceChange} />}
      <SaveFailureNotice />
      </FeedbackProvider>
      {GridOverlay ? <Suspense fallback={null}><GridOverlay /></Suspense> : null}
    </>
  )
}

function CatalogLoading() {
  const t = useT()
  return (
    <div aria-live="polite" className={styles.loading} role="status">
      <StatusText>
        {t('app.loading')}
      </StatusText>
    </div>
  )
}
