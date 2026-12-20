import { Alert } from '../../ui/Alert'
import { Checkbox } from '../../ui/Checkbox'
import { useActionResult } from '../../components/useActionResult'
import { useEffect, useRef } from 'react'
import { useT } from '../../i18n/useT'
import { enableDesktopNotifications } from '../../lib/notifications'
import { usePersonalWorkspace, type WorkspaceSettings as Settings } from '../shared/personalWorkspace'
import { Hint } from '../../ui/Text'
import { useAccountWatch, useConnection } from './connectionContext'
import styles from './WorkspaceSettings.module.css'

export function WorkspaceSettings() {
  const { session } = useConnection()
  const t = useT()
  const workspace = usePersonalWorkspace(session)
  const { busy, result: error, run, clear } = useActionResult<string | null>()
  const watchAccount = useAccountWatch()
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const toggleNotification = async (key: 'notifyComments' | 'notifyTodos', checked: boolean) => {
    if (!checked) { workspace.setSettings({ [key]: false }); return }
    const sameAccount = watchAccount()
    clear()
    return run({
      id: key,
      run: async () => {
        const allowed = await enableDesktopNotifications().catch(() => null)
        if (!active.current || !sameAccount()) return null
        if (allowed === null) return t('settings.workspace.enableFailed')
        if (!allowed) return t('settings.workspace.permissionDenied')
        workspace.setSettings({ [key]: true } as Partial<Settings>)
        return null
      },
    })
  }
  return <div><div className={styles.settings}>
    <Checkbox checked={workspace.settings.autoRefresh} disabled={!session} onCheckedChange={(value) => workspace.setSettings({ autoRefresh: value })}>{t('settings.workspace.autoRefresh')}</Checkbox>
    <Hint as="span" className={`${styles.hint} ${styles.hintBeforeNext}`}>{t('settings.workspace.autoRefreshHint')}</Hint>
    <Checkbox checked={workspace.settings.showActivity} disabled={!session} onCheckedChange={(value) => workspace.setSettings({ showActivity: value })}>{t('settings.workspace.showActivity')}</Checkbox>
    <Checkbox checked={workspace.settings.notifyComments} disabled={!session || busy} onCheckedChange={(value) => void toggleNotification('notifyComments', value)}>{t('settings.workspace.notifyComments')}</Checkbox>
    <Checkbox checked={workspace.settings.notifyTodos} disabled={!session || busy} onCheckedChange={(value) => void toggleNotification('notifyTodos', value)}>{t('settings.workspace.notifyTodos')}</Checkbox>
    <Hint as="span" className={styles.hint}>{t('settings.workspace.notifyHint')}</Hint>
    {error ? <Alert tone="warning">{error}</Alert> : null}
  </div></div>
}
