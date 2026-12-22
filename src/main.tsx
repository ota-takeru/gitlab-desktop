// Before react-dom, so the render audit's hook is there when React starts (development only).
import './lib/renderAuditDev'
// Next, so the language files load while the other modules evaluate.
import { localeReady } from './i18n/boot'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './ui/global.css'
import './ui/tokens.css'
import App from './App'
import { installZoom } from './app/preferences/zoom'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { readColorPreference, resolveColorMode } from './features/colorMode'
import { currentLocale, subscribeToLocale } from './i18n/i18n'
import { isTauri, setTextLanguage } from './lib/runtime'
import { NoStyleElements } from './ui/NoStyleElements'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element was not found.')
}

// React's default root error reporters include the exception and component
// stack in the developer console. The UI boundary owns user recovery, so the
// root callbacks deliberately remain silent and never receive application
// error details elsewhere.
const ignoreReactError = () => undefined

// Files that are not UTF-8 are read in the encoding the interface language suggests.
const syncTextLanguage = () => { if (isTauri()) setTextLanguage(currentLocale()).catch(() => undefined) }
subscribeToLocale(syncTextLanguage)

// The global CSS takes its colours from data-theme, so it is set before the first render; App keeps it up to date.
document.documentElement.dataset.theme = resolveColorMode(readColorPreference())

// Before the first render, so the app starts at the saved zoom.
installZoom()

void localeReady.then(() => createRoot(rootElement, {
  onCaughtError: ignoreReactError,
  onRecoverableError: ignoreReactError,
  onUncaughtError: ignoreReactError,
}).render(
  <StrictMode>
    <NoStyleElements>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </NoStyleElements>
  </StrictMode>,
))
