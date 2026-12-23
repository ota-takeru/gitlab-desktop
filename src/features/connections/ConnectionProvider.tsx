import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import {
  connectGitLab,
  connectGitLabFromGlab,
  disconnectGitLab,
  normalizeGitLabError,
  restoreGitLabSession,
  verifyGitLabSession,
  type ConnectGitLabInput,
} from '../../lib/gitlab'
import { translate } from '../../i18n/i18n'
import { isTauri } from '../../lib/runtime'
import { reauthenticateGitLab } from '../../lib/session'
import type { GitLabCommandError, GitLabSession } from '../../types/gitlab'
import { keepOnlyAccount } from '../../app/preferences/store'
import { clearPreferences } from '../shared/preferences'
import { readLastInstanceUrl, writeLastInstanceUrl } from './lastInstance'
import { AccountWatchContext, ConnectionContext, type ConnectionContextValue, type ConnectionStatus, type ReauthAccount, type WatchAccount } from './connectionContext'
import { withCleanup } from '../../lib/withCleanup'
import { useAction } from '../../components/useAction'

export type { ConnectionStatus, ReauthAccount } from './connectionContext'

interface AccountIdentity {
  instanceUrl: string
  userId: string
}

/**
 * The GitLab connection. `onAccountReset` runs at once when the user logs out or another account
 * replaces the connected one, to let go of what was kept for that account; operations started for it
 * learn of it through useAccountWatch.
 */
export function ConnectionProvider({ children, onAccountReset }: { children: ReactNode; onAccountReset?: () => void }) {
  const [session, setSession] = useState<GitLabSession | null>(null)
  const [status, setStatus] = useState<ConnectionStatus>(() => (isTauri() ? 'checking' : 'unsupported'))
  const [error, setError] = useState<GitLabCommandError | null>(null)
  const [reauthRequired, setReauthRequired] = useState<ReauthAccount | null>(null)
  const [restoreFailed, setRestoreFailed] = useState(false)
  const { run } = useAction()
  const operationRef = useRef(0)
  // Undefined while the account saved on this device is not known here: until the start has
  // opened it, and after that too if it could not. Null when there is none.
  const lastKnownAccountRef = useRef<AccountIdentity | null | undefined>(undefined)
  const accountGenerationRef = useRef(0)
  const onAccountResetRef = useRef(onAccountReset)
  useEffect(() => { onAccountResetRef.current = onAccountReset }, [onAccountReset])
  const resetAccount = useCallback(() => {
    accountGenerationRef.current += 1
    onAccountResetRef.current?.()
  }, [])
  const watchAccount = useCallback<WatchAccount>(() => {
    const generation = accountGenerationRef.current
    return () => accountGenerationRef.current === generation
  }, [])

  /** `saved` says that Rust opened the account saved on this device, so it replaces no other. */
  const adoptSession = useCallback((nextSession: GitLabSession, saved: boolean) => {
    const nextAccount = getAccountIdentity(nextSession)
    const previousAccount = lastKnownAccountRef.current
    const usedLast = keepOnlyAccount(nextAccount)
    const replaced = previousAccount === undefined
      ? !saved && !usedLast
      : previousAccount !== null && !sameAccount(previousAccount, nextAccount)
    if (replaced) resetAccount()
    lastKnownAccountRef.current = nextAccount
    writeLastInstanceUrl(nextSession.instanceUrl)
    setReauthRequired(null)
    setRestoreFailed(false)
    setSession(nextSession)
    setStatus('connected')
  }, [resetAccount])

  // The pins, tabs, saved searches and marks stay for the new token; another account removes them.
  const requireReauthentication = useCallback((expired: GitLabSession) => {
    operationRef.current += 1
    setReauthRequired({ instanceUrl: expired.instanceUrl, username: expired.user.username })
    setSession(null)
    setStatus('disconnected')
    setError(normalizeGitLabError({ code: 'AUTH_REQUIRED', message: translate('connection.errors.authRequired') }))
  }, [])

  const restore = useCallback(async () => {
    if (!isTauri()) {
      setStatus('unsupported')
      return null
    }
    const operation = ++operationRef.current
    setStatus('checking')
    setError(null)
    const outcome = await restoreGitLabSession().then((restored) => ({ restored }), (caught: unknown) => ({ caught }))
    if (operation !== operationRef.current) return null
    if ('caught' in outcome) {
      const nextError = normalizeGitLabError(outcome.caught)
      setSession(null)
      setError(nextError)
      setRestoreFailed(true)
      // An expired saved token can be replaced in place; Rust knows the account.
      const lastInstanceUrl = readLastInstanceUrl()
      if (nextError.code === 'AUTH_REQUIRED' && lastInstanceUrl) setReauthRequired({ instanceUrl: lastInstanceUrl, username: null })
      setStatus(nextError.code === 'AUTH_REQUIRED' ? 'disconnected' : 'error')
      return null
    }
    const restored = outcome.restored
    const validSession = restored && isSessionShape(restored) ? restored : null
    if (validSession) {
      adoptSession(validSession, true)
      // The saved answers show while GitLab confirms the account; Rust ends the session
      // and removes them if it is refused.
      void verifyGitLabSession(validSession.id).catch((caught: unknown) => {
        if (operation !== operationRef.current) return
        const nextError = normalizeGitLabError(caught)
        if (nextError.code === 'AUTH_REQUIRED') {
          requireReauthentication(validSession)
          return
        }
        operationRef.current += 1
        setSession(null)
        setError(nextError)
        setRestoreFailed(true)
        setStatus('error')
      })
    } else {
      if (lastKnownAccountRef.current === undefined) lastKnownAccountRef.current = null
      setSession(null)
      setRestoreFailed(false)
      setStatus('disconnected')
    }
    return validSession
  }, [adoptSession, requireReauthentication])

  useEffect(() => {
    let active = true
    const timer = isTauri() ? globalThis.setTimeout(() => { if (active) void restore() }, 0) : undefined
    return () => {
      active = false
      if (timer !== undefined) globalThis.clearTimeout(timer)
    }
  }, [restore])

  useEffect(() => {
    const handleAuthRequired = (event: Event) => {
      const failedSessionId = (event as CustomEvent<{ sessionId: string }>).detail?.sessionId
      if (!session || failedSessionId !== session.id) return
      requireReauthentication(session)
    }
    globalThis.addEventListener('gitlab-auth-required', handleAuthRequired)
    return () => globalThis.removeEventListener('gitlab-auth-required', handleAuthRequired)
  }, [requireReauthentication, session])

  const connectWith = useCallback(async (id: string, attempt: () => Promise<GitLabSession>, saved = false) => {
    return await run({ id, run: async () => {
      const previousSession = session
      if (!isTauri()) {
        const unsupported = new Error(translate('connection.errors.browserPreview'))
        setError(normalizeGitLabError(unsupported))
        setStatus('unsupported')
        return null
      }

      const operation = ++operationRef.current
      setStatus('checking')
      setError(null)
      const outcome = await attempt().then(
        (nextSession): { session: GitLabSession } | { caught: unknown } => isSessionShape(nextSession) ? { session: nextSession } : { caught: new Error(translate('connection.errors.invalidSession')) },
        (caught: unknown) => ({ caught }),
      )
      if (operation !== operationRef.current) return null
      if ('session' in outcome) {
        adoptSession(outcome.session, saved)
        return outcome.session
      }
      const nextError = normalizeGitLabError(outcome.caught)
      setSession(previousSession)
      setError(nextError)
      setStatus(previousSession ? 'connected' : nextError.code === 'AUTH_REQUIRED' || nextError.code === 'BUSY' ? 'disconnected' : 'error')
      return null
    } }) ?? null
  }, [adoptSession, run, session])

  const connect = useCallback((input: ConnectGitLabInput) => connectWith('connect', () => connectGitLab(input)), [connectWith])
  const connectFromGlab = useCallback((url: string) => connectWith('connectFromGlab', () => connectGitLabFromGlab(url)), [connectWith])
  // Rust reconnects the saved account and refuses another user's token before
  // changing anything, so unsent input and receipts are kept either way.
  const refreshToken = useCallback((token: string) => connectWith('refreshToken', () => reauthenticateGitLab(token), true), [connectWith])

  const disconnect = useCallback(async () => {
    const current = session
    if (!current) {
      setStatus(isTauri() ? 'disconnected' : 'unsupported')
      return
    }
    return run({ id: 'disconnect', run: async () => {
      const scope = { instanceUrl: current.instanceUrl, userId: current.user.id }
      const operation = ++operationRef.current
      let logoutAccepted = false
      setStatus('checking')
      setError(null)
      return withCleanup(async () => {
        try {
          await disconnectGitLab(current.id)
          logoutAccepted = true
          if (operation !== operationRef.current) return
          setReauthRequired(null)
          clearPreferences(scope)
          setSession(null)
          setStatus('disconnected')
        } catch (caught) {
          if (operation !== operationRef.current) return
          const nextError = normalizeGitLabError(caught)
          if (nextError.code === 'BUSY') {
            setError(nextError)
            setStatus('connected')
            return
          }
          logoutAccepted = true
          setReauthRequired(null)
          clearPreferences(scope)
          setSession(null)
          setError(nextError)
          setStatus('error')
        }
      }, () => {
        // Native refuses logout before touching private data while a write is
        // in flight; that refusal must retain the current input and session.
        if (logoutAccepted && operation === operationRef.current) {
          lastKnownAccountRef.current = null
          resetAccount()
        }
      })
    } })
  }, [resetAccount, run, session])

  const value = useMemo<ConnectionContextValue>(() => ({
    connect,
    connectFromGlab,
    disconnect,
    error,
    reauthRequired,
    refreshToken,
    restore,
    restoreFailed,
    session,
    status,
  }), [connect, connectFromGlab, disconnect, error, reauthRequired, refreshToken, restore, restoreFailed, session, status])

  return <ConnectionContext.Provider value={value}><AccountWatchContext.Provider value={watchAccount}>{children}</AccountWatchContext.Provider></ConnectionContext.Provider>
}

function isSessionShape(value: GitLabSession | null): value is GitLabSession {
  return Boolean(value && typeof value.id === 'string' && typeof value.instanceUrl === 'string' && value.user && typeof value.user.id === 'string' && typeof value.user.username === 'string')
}

function getAccountIdentity(session: GitLabSession): AccountIdentity {
  return { instanceUrl: session.instanceUrl, userId: session.user.id }
}

function sameAccount(left: AccountIdentity, right: AccountIdentity): boolean {
  return left.instanceUrl === right.instanceUrl && left.userId === right.userId
}
