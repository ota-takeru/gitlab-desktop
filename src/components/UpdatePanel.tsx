import CheckCircleOutlineRoundedIcon from '../ui/icons/CheckCircleOutlineRounded'
import CloseRoundedIcon from '../ui/icons/CloseRounded'
import DownloadOutlinedIcon from '../ui/icons/DownloadOutlined'
import ErrorOutlineRoundedIcon from '../ui/icons/ErrorOutlineRounded'
import ScheduleRoundedIcon from '../ui/icons/ScheduleRounded'
import WarningAmberRoundedIcon from '../ui/icons/WarningAmberRounded'
import { Button } from '../ui/Button'
import { Dialog, DialogBody, DialogTitle } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import { Tooltip } from '../ui/Tooltip'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { translate } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import { checkAppUpdate, downloadAppUpdate, installAppUpdate, type AppUpdate } from '../lib/updater'
import { CURRENT_RELEASE_NOTES, releaseNoteLines } from '../lib/releaseNotes'
import { getRuntimeInfo, isTauri } from '../lib/runtime'
import { normalizeGitLabError } from '../lib/gitlab'
import { isGitLabErrorShape } from '../types/gitlab'
import { flushComposerBuffers } from '../features/mergeRequests/useComposerBuffer'
import { unsentItems, type UnsentTarget } from '../lib/windowSafety'
import { useConfirm } from './feedbackContext'
import { RelativeTime } from './RelativeTime'
import { firstLine } from '../ui/rows'
import { panelFrame } from '../ui/lines'
import { Tag, type TagTone } from '../ui/Tag'
import { UpdateNavButton } from './UpdateNavButton'
import { withItems } from './withItems'
import { Body, ItemTitle, Meta, StatusText } from '../ui/Text'
import { Row } from './Row'
import styles from './UpdatePanel.module.css'

export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000
/** Returning to the window checks again once the last check is this old. */
const RETURN_CHECK_AFTER_MS = 15 * 60 * 1000
/** A dismissed check failure stays out of the footer this long, also across launches. */
const CHECK_ERROR_DISMISS_MS = 24 * 60 * 60 * 1000
const CHECK_ERROR_DISMISSED_KEY = 'gitlab-desktop:update-check-error-dismissed-at'

type UpdateState =
  | { status: 'pending' }
  // The signed package downloads in the background; installing stays the user's action.
  | { status: 'available'; update: AppUpdate; download: 'pending' | 'ready' | 'failed'; downloadError?: string }
  | { status: 'current' }
  | { status: 'unconfigured' }
  | { status: 'error'; message: string; source: 'check' | 'install' }
  | { status: 'installing' }
  | { status: 'installed' }

interface UpdateSnapshot {
  state: UpdateState
  lastCheckedAt: number | null
}

/** Tauri rejects with plain `{ code, message }` objects, not Error instances. */
function errorMessage(error: unknown, fallback: string) {
  if (isGitLabErrorShape(error)) error = normalizeGitLabError(error)
  if (error instanceof Error && error.message) return error.message
  const message = error && typeof error === 'object' ? (error as { message?: unknown }).message : error
  return typeof message === 'string' && message ? message : fallback
}

// One updater state for the whole window: the footer and the settings show the
// same check, and a second mounted panel never starts a second check or install.
const listeners = new Set<() => void>()
let snapshot: UpdateSnapshot = initialSnapshot()
let subscribers = 0
let generation = 0
let busy = false
let downloading = false
let initialCheck: ReturnType<typeof globalThis.setTimeout> | undefined
let periodicCheck: ReturnType<typeof globalThis.setInterval> | undefined

function initialSnapshot(): UpdateSnapshot {
  return { lastCheckedAt: null, state: { status: isTauri() ? 'pending' : 'unconfigured' } }
}

function publish(next: Partial<UpdateSnapshot>) {
  snapshot = { ...snapshot, ...next }
  listeners.forEach((listener) => listener())
}

function resetUpdater() {
  generation += 1
  busy = false
  downloading = false
  snapshot = initialSnapshot()
}

function subscribeToUpdates(listener: () => void) {
  listeners.add(listener)
  subscribers += 1
  if (subscribers === 1) {
    resetUpdater()
    if (isTauri()) {
      initialCheck = globalThis.setTimeout(() => void checkForUpdate(), 0)
      periodicCheck = globalThis.setInterval(() => void checkForUpdate(), UPDATE_CHECK_INTERVAL_MS)
      document.addEventListener('visibilitychange', checkOnReturn)
      globalThis.addEventListener('focus', checkOnReturn)
    }
  }
  return () => {
    listeners.delete(listener)
    subscribers -= 1
    if (subscribers === 0) {
      globalThis.clearTimeout(initialCheck)
      globalThis.clearInterval(periodicCheck)
      document.removeEventListener('visibilitychange', checkOnReturn)
      globalThis.removeEventListener('focus', checkOnReturn)
      resetUpdater()
    }
  }
}

function getUpdateSnapshot() { return snapshot }

/**
 * The first check is skipped while the window is hidden; without this the status would stay 「確認中」.
 * Coming back to the window also finds a release published meanwhile, without waiting for the interval.
 */
function checkOnReturn() {
  if (snapshot.lastCheckedAt === null ? snapshot.state.status === 'pending' : Date.now() - snapshot.lastCheckedAt >= RETURN_CHECK_AFTER_MS) void checkForUpdate()
}

async function checkForUpdate() {
  // Rust runs one updater operation at a time; a running download is not interrupted.
  if (!isTauri() || document.visibilityState !== 'visible' || busy || downloading) return
  busy = true
  const current = generation
  let download = false
  // A found update stays offered while it is checked again, so its install button does not blink.
  const found = snapshot.state.status === 'available' ? snapshot.state : null
  if (snapshot.state.status !== 'installing' && !found) publish({ state: { status: 'pending' } })
  try {
    const result = await checkAppUpdate()
    if (current !== generation) return
    download = Boolean(result.configured && result.version && !result.downloaded)
    publish({
      lastCheckedAt: Date.now(),
      state: !result.configured ? { status: 'unconfigured' } : result.version ? { download: result.downloaded ? 'ready' : 'pending', status: 'available', update: result } : { status: 'current' },
    })
  } catch (error) {
    if (current !== generation) return
    // A failed re-check does not take back an update that was already found.
    publish({ lastCheckedAt: Date.now(), state: found ?? { message: errorMessage(error, translate('common.update.checkFailed')), source: 'check', status: 'error' } })
  } finally {
    if (current === generation) busy = false
  }
  if (download) void downloadUpdate()
}

/** Downloads and verifies the found update in the background; it never installs. */
async function downloadUpdate() {
  if (downloading) return
  downloading = true
  const current = generation
  let failure: string | null = null
  try {
    await downloadAppUpdate()
  } catch (error) {
    failure = errorMessage(error, translate('common.update.downloadFailed'))
  }
  if (current !== generation) return
  downloading = false
  // An install the user started meanwhile owns the state.
  if (snapshot.state.status !== 'available') return
  publish({ state: failure ? { ...snapshot.state, download: 'failed', downloadError: failure } : { ...snapshot.state, download: 'ready', downloadError: undefined } })
}

/** Only ever called from the user's click: the app never restarts by itself. */
async function installUpdate() {
  if (busy) return
  busy = true
  const current = generation
  publish({ state: { status: 'installing' } })
  try {
    if (!await flushComposerBuffers()) {
      throw new Error(translate('common.update.saveDraftsFailed'))
    }
    await installAppUpdate()
    if (current === generation) publish({ state: { status: 'installed' } })
  } catch (error) {
    if (current === generation) publish({ state: { message: errorMessage(error, translate('common.update.installFailed')), source: 'install', status: 'error' } })
  } finally {
    if (current === generation) busy = false
  }
}

function checkErrorDismissedRecently(): boolean {
  try {
    const dismissedAt = Number(globalThis.localStorage?.getItem(CHECK_ERROR_DISMISSED_KEY))
    return Number.isFinite(dismissedAt) && Date.now() - dismissedAt < CHECK_ERROR_DISMISS_MS
  } catch {
    return false
  }
}

function rememberCheckErrorDismissed() {
  try { globalThis.localStorage?.setItem(CHECK_ERROR_DISMISSED_KEY, String(Date.now())) } catch { /* Dismissed for this session only. */ }
}

/**
 * The install click: at once, or after naming the screens with unsent input, edits or unconfirmed operations
 * and asking, so an update is never out of reach while something is held back.
 */
function useInstall(autoInstallAllowed: boolean, onOpenUnsent?: (target: UnsentTarget) => void) {
  const t = useT()
  const confirm = useConfirm()
  return async () => {
    if (!autoInstallAllowed && !await confirm({
      cancelLabel: t('common.closeProtection.back'),
      confirmLabel: t('common.update.restartAndUpdate'),
      message: (cancel) => withItems(t('common.update.unsentMessage'), unsentItems(), onOpenUnsent && ((target) => { cancel(); onOpenUnsent(target) })),
      title: t('common.closeProtection.unsentTitle'),
    })) return
    await installUpdate()
  }
}

/**
 * Shows the navigation's install button only while an update is available.
 * The always-mounted footer panel owns the installing dialog.
 */
export function UpdateSidebarButton({ autoInstallAllowed = false, collapsed, onOpenUnsent }: { autoInstallAllowed?: boolean; collapsed: boolean; onOpenUnsent?: (target: UnsentTarget) => void }) {
  const { state } = useSyncExternalStore(subscribeToUpdates, getUpdateSnapshot, getUpdateSnapshot)
  const install = useInstall(autoInstallAllowed, onOpenUnsent)
  if (state.status !== 'available' || !state.update.version) return null
  return <UpdateNavButton collapsed={collapsed} onClick={() => void install()} version={state.update.version} />
}

// The window can show more than one panel, such as the footer's and the settings'. Only the panel mounted first draws
// the dialog of an installation: two modal dialogs opened together would each hide the other from assistive technology.
const dialogOwners: symbol[] = []
const dialogOwnerListeners = new Set<() => void>()

function subscribeToDialogOwners(listener: () => void) {
  dialogOwnerListeners.add(listener)
  return () => { dialogOwnerListeners.delete(listener) }
}

function useOwnsInstallingDialog(): boolean {
  const [owner] = useState(() => Symbol('update panel'))
  useEffect(() => {
    dialogOwners.push(owner)
    dialogOwnerListeners.forEach((listener) => listener())
    return () => {
      dialogOwners.splice(dialogOwners.indexOf(owner), 1)
      dialogOwnerListeners.forEach((listener) => listener())
    }
  }, [owner])
  const ownsDialog = () => dialogOwners[0] === owner
  return useSyncExternalStore(subscribeToDialogOwners, ownsDialog, ownsDialog)
}

export interface UpdatePanelProps {
  /** Whether nothing unsent holds the app back; otherwise installing asks first. */
  autoInstallAllowed?: boolean
  compact?: boolean
  /** A small indicator for the window's footer: only an available update or a failure shows. */
  notificationOnly?: boolean
  /** Goes to a screen the install confirmation names. */
  onOpenUnsent?: (target: UnsentTarget) => void
}

export function UpdatePanel({ autoInstallAllowed = false, compact = false, notificationOnly = false, onOpenUnsent }: UpdatePanelProps) {
  const t = useT()
  const inTauri = isTauri()
  const { lastCheckedAt, state } = useSyncExternalStore(subscribeToUpdates, getUpdateSnapshot, getUpdateSnapshot)
  const [dismissedError, setDismissedError] = useState<UpdateState | null>(null)
  const [currentVersion, setCurrentVersion] = useState<string | null>(null)
  const showsVersion = inTauri && !compact && !notificationOnly
  useEffect(() => {
    if (!showsVersion) return undefined
    let active = true
    getRuntimeInfo().then((info) => { if (active && typeof info?.appVersion === 'string') setCurrentVersion(info.appVersion) }).catch(() => undefined)
    return () => { active = false }
  }, [showsVersion])

  const check = () => void checkForUpdate()
  const install = useInstall(autoInstallAllowed, onOpenUnsent)
  const availableVersion = state.status === 'available' ? state.update.version : null
  const copy = getCopy(state, inTauri)
  const isBusy = state.status === 'pending' || state.status === 'installing'
  const ownsDialog = useOwnsInstallingDialog()
  const installingDialog = state.status === 'installing' && ownsDialog ? (
    <Dialog open size="fit">
      <DialogTitle>{t('common.update.installingTitle')}</DialogTitle>
      <DialogBody>
        <Body tone="muted">
          {t('common.update.installingMessage')}
        </Body>
      </DialogBody>
    </Dialog>
  ) : null
  const installButton = (size: 'small' | 'medium') => (
    <Tooltip content={t('common.update.installHint')}>
      <span className={styles.installSlot}>
        <Button compact={size === 'small'} disabled={isBusy} icon={size === 'medium' ? <DownloadOutlinedIcon /> : undefined} kind={size === 'small' ? 'plain' : 'primary'} onClick={() => void install()}>
          {t('common.update.restartAndUpdate')}
        </Button>
      </span>
    </Tooltip>
  )

  if (notificationOnly) {
    // The footer keeps its height whatever shows here, so the page never shifts.
    const hiddenError = state.status === 'error' && (state === dismissedError || (state.source === 'check' && checkErrorDismissedRecently()))
    const errorNotice = (message: string, onClose: () => void) => <>
      <Row aria-label={t('common.update.label')} as="section" gap={4} className={styles.notice}>
        <WarningAmberRoundedIcon color="warning" fontSize="inherit" />
        <StatusText as="span" className={styles.noticeText} role="status" size="sm" title={message} tone="warning" truncate>{message}</StatusText>
        <IconButton label={t('common.update.closeNotice')} onClick={onClose} compact tooltip={t('common.update.close')}>
            <CloseRoundedIcon fontSize="inherit" />
          </IconButton>
      </Row>
      {installingDialog}
    </>
    if (state.status === 'available') {
      // A failed background download is a notice; the update stays installable, downloading on install.
      if (state.download === 'failed' && state !== dismissedError) return errorNotice(state.downloadError ?? t('common.update.downloadFailed'), () => setDismissedError(state))
      const availableNotice = state.download === 'ready' ? t('common.update.noticeDownloaded', { version: String(availableVersion) }) : t('common.update.noticeAvailable', { version: String(availableVersion) })
      return <>
        <Row aria-label={t('common.update.label')} as="section" gap={4} className={styles.notice}>
          <StatusText as="span" className={styles.noticeText} size="sm" title={availableNotice} truncate>{availableNotice}</StatusText>
          {installButton('small')}
        </Row>
        {installingDialog}
      </>
    }
    if (state.status === 'error' && !hiddenError) {
      return errorNotice(state.message, () => { setDismissedError(state); if (state.source === 'check') rememberCheckErrorDismissed() })
    }
    return installingDialog
  }

  if (compact) {
    return <>
      <section aria-label={t('common.update.label')} className={`${panelFrame()} ${styles.card}`}><div className={styles.content}>
        <div className={styles.group}>
          <Row gap={8} className={styles.line}>
            <Tag label={copy.label} tone={copy.tone} />
            <StatusText aria-live="polite" as="span" className={styles.title} size="sm" tone="inherit">{copy.title}{availableVersion ? ` · v${availableVersion}` : ''}</StatusText>
            {inTauri ? <Button disabled={isBusy} onClick={check}>{t('common.update.check')}</Button> : null}
            {state.status === 'available' ? installButton('small') : null}
          </Row>
          {state.status === 'error' || state.status === 'installing' ? <StatusText as="span" size="sm">{copy.message}</StatusText> : null}
          {state.status === 'available' ? <StatusText as="span" size="sm" tone={state.download === 'failed' ? 'warning' : 'muted'}>{downloadStatus(state)}</StatusText> : null}
        </div>
      </div></section>
      {installingDialog}
    </>
  }

  // The settings page: its section already carries the heading.
  return <>
    <div className={styles.settings}>
      <Row aria-atomic="true" aria-live="polite" align="top" gap={8}>
        <div className={firstLine('body')}>{copy.icon}</div>
        <div className={styles.summary}>
          <Row gap={8} className={styles.line}>
            <ItemTitle size="sm">{copy.title}</ItemTitle>
            <Tag label={copy.label} tone={copy.tone} />
          </Row>
          {state.status === 'available' ? <ItemTitle size="sm">v{state.update.version}</ItemTitle> : null}
          {state.status === 'available' ? <StatusText as="span" size="sm" tone={state.download === 'failed' ? 'warning' : 'muted'}>{downloadStatus(state)}</StatusText> : null}
          <StatusText as="span" size="sm">{copy.message}</StatusText>
        </div>
      </Row>
      {inTauri ? <Row gap={12} className={styles.line}>
        <Meta>{t('common.update.currentVersion', { version: currentVersion ? `v${currentVersion}` : '—' })}</Meta>
        {lastCheckedAt ? <RelativeTime prefix={t('common.update.lastChecked')} value={new Date(lastCheckedAt).toISOString()} /> : <Meta>{t('common.update.lastCheckedNever')}</Meta>}
      </Row> : null}
      <Row gap={8} className={styles.actions}>
        {inTauri ? <Button disabled={isBusy} onClick={check} kind="secondary">{t('common.update.check')}</Button> : null}
        {state.status === 'available' ? installButton('medium') : null}
      </Row>
      {state.status === 'available' ? <ReleaseNotes notes={state.update.notes} title={t('common.update.changesIn', { version: `v${state.update.version}` })} /> : null}
      {currentVersion ? <ReleaseNotes notes={CURRENT_RELEASE_NOTES} title={t('common.update.changesIn', { version: `v${currentVersion}` })} /> : null}
    </div>
    {installingDialog}
  </>
}

/** The changes a release ships, one per line, under a heading naming its version. */
function ReleaseNotes({ notes, title }: { notes: string | null | undefined; title: string }) {
  const lines = releaseNoteLines(notes)
  if (!lines.length) return null
  return <section className={styles.group} aria-label={title}>
    <ItemTitle size="sm">{title}</ItemTitle>
    <ul className={styles.notes}>
      {lines.map((line, index) => <Body as="li" key={index}>{line}</Body>)}
    </ul>
  </section>
}

function downloadStatus(state: Extract<UpdateState, { status: 'available' }>): string {
  if (state.download === 'ready') return translate('common.update.downloadReady')
  if (state.download === 'failed') return state.downloadError ?? translate('common.update.downloadFailed')
  return translate('common.update.downloading')
}

function getCopy(state: UpdateState, inTauri: boolean): {
  label: string
  tone: TagTone
  title: string
  message: string
  icon: React.ReactNode
} {
  if (!inTauri) {
    return {
      label: translate('common.update.preview.label'),
      tone: 'warning',
      title: translate('common.update.preview.title'),
      message: translate('common.update.preview.message'),
      icon: <ScheduleRoundedIcon color="warning" fontSize="small" />,
    }
  }
  if (state.status === 'pending') {
    return {
      label: translate('common.update.pending.label'),
      tone: 'info',
      title: translate('common.update.pending.title'),
      message: translate('common.update.pending.message'),
      icon: <ScheduleRoundedIcon color="info" fontSize="small" />,
    }
  }
  if (state.status === 'available') {
    return {
      label: state.download === 'ready' ? translate('common.update.available.downloaded') : translate('common.update.available.label'),
      tone: 'success',
      title: translate('common.update.available.title'),
      message: translate('common.update.available.message'),
      icon: <DownloadOutlinedIcon color="success" fontSize="small" />,
    }
  }
  if (state.status === 'installing') {
    return {
      label: translate('common.update.installing.label'),
      tone: 'info',
      title: translate('common.update.installing.title'),
      message: translate('common.update.installing.message'),
      icon: <ScheduleRoundedIcon color="info" fontSize="small" />,
    }
  }
  if (state.status === 'installed') {
    return {
      label: translate('common.update.installed.label'),
      tone: 'success',
      title: translate('common.update.installed.title'),
      message: translate('common.update.installed.message'),
      icon: <CheckCircleOutlineRoundedIcon color="success" fontSize="small" />,
    }
  }
  if (state.status === 'current') {
    return {
      label: translate('common.update.current.label'),
      tone: 'success',
      title: translate('common.update.current.title'),
      message: translate('common.update.current.message'),
      icon: <CheckCircleOutlineRoundedIcon color="success" fontSize="small" />,
    }
  }
  if (state.status === 'error') {
    return {
      label: state.source === 'install' ? translate('common.update.error.installLabel') : translate('common.update.error.checkLabel'),
      tone: 'error',
      title: state.source === 'install' ? translate('common.update.error.installTitle') : translate('common.update.error.checkTitle'),
      message: state.message,
      icon: <ErrorOutlineRoundedIcon color="error" fontSize="small" />,
    }
  }
  return {
    label: translate('common.update.unconfigured.label'),
    tone: 'neutral',
    title: translate('common.update.unconfigured.title'),
    message: translate('common.update.unconfigured.message'),
    icon: <ScheduleRoundedIcon color="disabled" fontSize="small" />,
  }
}
