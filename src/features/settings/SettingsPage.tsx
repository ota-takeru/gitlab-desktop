import { Button } from '../../ui/Button'
import { Dialog, DialogBody, DialogTitle } from '../../ui/Dialog'
import { delayedReveal } from '../../components/paneMotion'
import styles from '../../app/shell/workspace.module.css'
import { Body, Hint, StatusText } from '../../ui/Text'
import { Field, FieldLabel } from '../../ui/Field'
import { Select } from '../../ui/Select'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import { lazy, Suspense } from 'react'
import { useConfirm } from '../../components/feedbackContext'
import { SettingsSection } from '../../components/SettingsSection'
import { UpdatePanel } from '../../components/UpdatePanel'
import { setLocalePreference } from '../../i18n/i18n'
import { localeNames, supportedLocales, systemLocale, type LocalePreference } from '../../i18n/locales'
import { useLocalePreference, useT } from '../../i18n/useT'
import { clearLocalDrafts } from '../../lib/localDrafts'
import type { UnsentTarget } from '../../lib/windowSafety'
import type { ColorPreference } from '../colorMode'
import { useConnection } from '../connections/connectionContext'
import { ConnectionView } from '../connections/ConnectionView'
import { clearGitLabCache } from '../../lib/gitlab'
import { clearCommentBuffers, flushComposerBuffers } from '../../components/useComposerBuffer'
import { FailureList } from './FailureList'
import { TimingSettings } from './TimingSettings'
import { WorkspaceSettings } from '../connections/WorkspaceSettings'
import { Row } from '../../ui/Row'
import { useActionResult } from '../../components/useActionResult'

interface ColorPreferenceProps { colorPreference: ColorPreference; onColorPreferenceChange: (preference: ColorPreference) => void }
const ScanFolders = lazy(() => import('../mergeRequests/LocalChanges').then(({ ScanFolders }) => ({ default: ScanFolders })))
export function SettingsPage({ autoInstallAllowed, colorPreference, onColorPreferenceChange, onOpenUnsent, onShowShortcuts }: ColorPreferenceProps & { autoInstallAllowed: boolean; onOpenUnsent: (target: UnsentTarget) => void; onShowShortcuts: () => void }) {
  const { session } = useConnection()
  const t = useT()
  return <div>
    <Hint className={styles.settingsDescription} size="md">{t('settings.description')}</Hint>
    <SettingsSection description={t('settings.connection.description')} id="settings-connection" title={t('settings.connection.title')}><ConnectionView /></SettingsSection>
    <SettingsSection description={t('settings.display.description')} id="settings-display" title={t('settings.display.title')}>
      <ToggleGroup required label={t('settings.display.colorScheme')} onValueChange={onColorPreferenceChange} value={colorPreference}>
        <ToggleGroupItem value="system">{t('settings.display.system')}</ToggleGroupItem>
        <ToggleGroupItem value="light">{t('settings.display.light')}</ToggleGroupItem>
        <ToggleGroupItem value="dark">{t('settings.display.dark')}</ToggleGroupItem>
      </ToggleGroup>
    </SettingsSection>
    <SettingsSection description={t('settings.language.description')} id="settings-language" title={t('settings.language.title')}><LanguageSettings /></SettingsSection>
    <SettingsSection description={t('settings.workspace.description')} id="settings-workspace" title={t('settings.workspace.title')}><WorkspaceSettings /></SettingsSection>
    {session ? <SettingsSection description={t('settings.local.description')} id="settings-local" title={t('settings.local.title')}><Suspense fallback={<StatusText className={delayedReveal} role="status">{t('app.loading')}</StatusText>}><ScanFolders sessionId={session.id} userId={session.user.id} /></Suspense></SettingsSection> : null}
    <SettingsSection description={t('settings.update.description')} id="settings-update" title={t('settings.update.title')}><UpdatePanel autoInstallAllowed={autoInstallAllowed} onOpenUnsent={onOpenUnsent} /></SettingsSection>
    <SettingsSection description={t('settings.shortcuts.description')} id="settings-shortcuts" title={t('settings.shortcuts.title')}>
      <div className={styles.shortcuts}>
        <Hint size="md">{t('settings.shortcuts.hint')}</Hint>
        <Button onClick={onShowShortcuts} variant="outline">{t('settings.shortcuts.show')}</Button>
      </div>
    </SettingsSection>
    <SettingsSection description={t('settings.timings.description')} id="settings-timings" title={t('settings.timings.title')}><TimingSettings /></SettingsSection>
    <SettingsSection description={t('settings.failures.description')} id="settings-failures" title={t('settings.failures.title')}><FailureList /></SettingsSection>
    <SettingsSection description={t('settings.data.description')} id="settings-data" title={t('settings.data.title')}><CacheSettings sessionId={session?.id ?? null} /></SettingsSection>
  </div>
}

function LanguageSettings() {
  const t = useT()
  const preference = useLocalePreference()
  return <Field className={styles.language}><FieldLabel>{t('settings.language.label')}</FieldLabel><Select<LocalePreference>
    items={[{ value: 'system', label: t('settings.language.system', { language: localeNames[systemLocale()] }) }, ...supportedLocales.map((option) => ({ value: option, label: localeNames[option], lang: option }))]}
    onValueChange={(next) => { void setLocalePreference(next) }}
    value={preference}
  /></Field>
}

export function CacheSettings({ sessionId }: { sessionId: string | null }) {
  const { result: status, active, busy, run } = useActionResult<string>()
  const discarding = active === 'discardInputs'
  const confirm = useConfirm()
  const t = useT()
  const clear = () => {
    if (!sessionId) return
    return run({
      id: 'clearCache',
      run: async () => {
        try {
          await clearGitLabCache(sessionId)
          return t('settings.data.cacheCleared')
        } catch (error) {
          return error instanceof Error ? error.message : t('settings.data.cacheClearFailed')
        }
      },
    })
  }
  const discardInputs = async () => {
    if (!await confirm({ confirmLabel: t('settings.data.discard.confirm'), destructive: true, message: t('settings.data.discard.message'), title: t('settings.data.discard.title') })) return
    return run({
      id: 'discardInputs',
      run: async () => {
        try {
          if (sessionId) {
            if (!await flushComposerBuffers()) return t('settings.data.discard.saveFailed')
            await clearLocalDrafts(sessionId)
          }
          clearCommentBuffers()
          return t('settings.data.discard.done')
        } catch {
          return t('settings.data.discard.failed')
        }
      },
    })
  }
  return <div className={styles.data}>
    <Dialog width="fit" open={discarding}><DialogTitle>{t('settings.data.discard.progressTitle')}</DialogTitle><DialogBody><Body>{t('settings.data.discard.progress')}</Body></DialogBody></Dialog>
    <Hint size="md">{t('settings.data.note')}</Hint>
    <Row className={styles.dataActions} gap={8}>
      <Button disabled={busy || !sessionId} onClick={() => void clear()} variant="outline">{t('settings.data.clearCache')}</Button>
      <Button variant="outline" tone="danger" disabled={busy} onClick={() => void discardInputs()}>{t('settings.data.discard.button')}</Button>
    </Row>
    {status ? <StatusText as="span" role="status" size="sm">{status}</StatusText> : null}
  </div>
}
