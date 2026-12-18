import { usePendingHash, queryParams } from './app/router/navigation'
import { usePreference } from './app/preferences/store'
import { lazy, Suspense, useEffect, useState } from 'react'

import styles from './App.module.css'
import { ClientScreens } from './app/screens'
import { FeedbackProvider } from './components/Feedback'
import { SaveFailureNotice } from './features/shared/SaveFailureNotice'
import { colorPreference, useSystemColorMode, type ColorPreference } from './features/colorMode'
import { useT } from './i18n/useT'
import { StatusText } from './ui/Text'

const DevelopmentApp = import.meta.env.DEV ? lazy(() => import('./pages/DevelopmentApp')) : null
const FixtureApp = import.meta.env.DEV ? lazy(() => import('./pages/FixtureApp')) : null
const GridOverlay = import.meta.env.DEV ? lazy(() => import('./components/GridOverlay').then((module) => ({ default: module.GridOverlay }))) : null

/** Development screens accept `theme=light|dark` (in the hash or the query) to open in a fixed theme without saving it. */
function routeThemeOverride(route: string): 'light' | 'dark' | null {
  if (!import.meta.env.DEV) return null
  const theme = new URLSearchParams(route.split('?')[1] ?? '').get('theme') ?? queryParams().get('theme')
  return theme === 'light' || theme === 'dark' ? theme : null
}

function developmentRouteSnapshot(hash: string) {
  if (!import.meta.env.DEV) return ''
  const route = hash.replace(/^#/u, '')
  return route.startsWith('foundation') || routeThemeOverride(route) ? route : ''
}

export default function App() {
  const [preference, setPreference] = usePreference(colorPreference)
  const route = usePendingHash(developmentRouteSnapshot)
  const [ignoredOverride, ignoreOverride] = useState<string | null>(null)
  const systemMode = useSystemColorMode()
  const mode = (ignoredOverride === route ? null : routeThemeOverride(route)) ?? (preference === 'system' ? systemMode : preference)
  const developmentRoute = DevelopmentApp && route.startsWith('foundation')
  // `?fixture=<state>` keeps the client's own hash routes working.
  const fixtureMode = FixtureApp && queryParams().has('fixture')
  // The token custom properties of src/ui/tokens.css follow this attribute (D6).
  useEffect(() => { document.documentElement.dataset.theme = mode }, [mode])
  const onColorPreferenceChange = (next: ColorPreference) => {
    setPreference(next)
    ignoreOverride(route)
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
      ) : <ClientScreens colorPreference={preference} onColorPreferenceChange={onColorPreferenceChange} />}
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
