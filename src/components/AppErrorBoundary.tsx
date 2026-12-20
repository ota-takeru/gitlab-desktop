import { openSettings, reloadApp } from '../app/router/navigation'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Component, Fragment, type ReactNode } from 'react'

import { useT } from '../i18n/useT'
import { Surface } from '../ui/Surface'
import { Lead, PaneTitle } from '../ui/Text'
import styles from './AppErrorBoundary.module.css'

interface AppErrorBoundaryProps {
  children: ReactNode
  /** Fills one pane instead of the window, so the rest of the shell keeps working. */
  embedded?: boolean
}

interface AppErrorBoundaryState {
  hasError: boolean
  resetKey: number
  retryCount: number
}

/**
 * Keeps rendering failures inside the app recoverable without exposing the
 * exception object to the UI or to an application logger.
 */
export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    resetKey: 0,
    retryCount: 0,
  }

  static getDerivedStateFromError(): Partial<AppErrorBoundaryState> {
    return { hasError: true }
  }

  private retry = () => {
    this.setState((state) => ({
      hasError: false,
      resetKey: state.resetKey + 1,
      retryCount: state.retryCount + 1,
    }))
  }

  private goToConnectionSettings = () => {
    openSettings()
    this.setState((state) => ({
      hasError: false,
      resetKey: state.resetKey + 1,
      retryCount: 0,
    }))
  }

  render() {
    if (this.state.hasError) {
      return (
        <AppErrorFallback
          embedded={this.props.embedded}
          onGoToConnectionSettings={this.goToConnectionSettings}
          onRetry={this.retry}
          retryCount={this.state.retryCount}
        />
      )
    }

    // Changing the fragment key remounts the failed subtree when the user
    // retries, which also clears stale local component state.
    return <Fragment key={this.state.resetKey}>{this.props.children}</Fragment>
  }
}

interface AppErrorFallbackProps {
  onGoToConnectionSettings: () => void
  onRetry: () => void
  retryCount: number
  embedded?: boolean
}

export function AppErrorFallback({
  onGoToConnectionSettings,
  onRetry,
  retryCount,
  embedded = false,
}: AppErrorFallbackProps) {
  const t = useT()
  const Wrapper = embedded ? 'div' : 'main'
  return (
    <div aria-label={t('common.errorBoundary.label')} className={embedded ? styles.fallback : `${styles.fallback} ${styles.window}`} role="alert">
      <Surface renderAs={Wrapper} outline="panel" className={styles.panel}>
        <div className={styles.content}>
          <PaneTitle>
            {t('common.errorBoundary.title')}
          </PaneTitle>
          <Lead>
            {t('common.errorBoundary.message')}
          </Lead>
          {retryCount > 0 ? (
            <Alert tone="warning">
              {t('common.errorBoundary.retryFailed')}
            </Alert>
          ) : null}
          <div
            className={styles.actions}
          >
            <Button onClick={onRetry} variant="solid">
              {t('common.errorBoundary.retry')}
            </Button>
            <Button onClick={onGoToConnectionSettings} variant="outline">
              {t('common.errorBoundary.goToSettings')}
            </Button>
            {embedded ? null : (
              <Button onClick={reloadApp}>
                {t('common.errorBoundary.reload')}
              </Button>
            )}
          </div>
        </div>
      </Surface>
    </div>
  )
}
