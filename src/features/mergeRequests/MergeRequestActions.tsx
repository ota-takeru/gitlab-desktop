import CallMergeRoundedIcon from '../../ui/icons/CallMergeRounded'
import CheckCircleOutlineRoundedIcon from '../../ui/icons/CheckCircleOutlineRounded'
import ExpandMoreRoundedIcon from '../../ui/icons/ExpandMoreRounded'
import InfoOutlinedIcon from '../../ui/icons/InfoOutlined'
import WarningAmberRoundedIcon from '../../ui/icons/WarningAmberRounded'
import { Button } from '../../ui/Button'
import { Pressable } from '../../ui/Pressable'
import styles from './MergeRequestActions.module.css'
import { MenuItemText } from '../../ui/MenuItemText'
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '../../ui/Menu'
import { Tooltip } from '../../ui/Tooltip'
import { memo } from 'react'

import { StateIcon } from '../../components/StateIcon'
import { useT } from '../../i18n/useT'
import type { MergeRequest } from '../../types/gitlab'
import { Divider } from '../../ui/Surface'
import { Meta } from '../../ui/Text'
import type { MergeView } from './mergeActions'
import type { MergeActions } from './useMergeActions'

export interface MergeRequestActionsProps {
  mergeRequest: MergeRequest
  disabled: boolean
  view: MergeView
  actions: MergeActions
  onOpenMerge: () => void
}

/**
 * The MR's operations beside the header's approve button: request changes and
 * the step that moves the MR on (marking the user's own Draft ready, the merge dialog, cancelling
 * auto-merge, rebase or reopen) as buttons, then a menu for rebase on demand, Draft and close. Each write is sent once with what the user saw, so GitLab refuses
 * it when the MR changed meanwhile.
 */
/** Memoized: the MR page renders on every file or tab switch, the actions only when the MR or the lock changes. */
export const MergeRequestActions = memo(function MergeRequestActions({ actions, disabled, mergeRequest, onOpenMerge, view }: MergeRequestActionsProps) {
  const t = useT()
  const { status: readiness, opened, isReviewer, step } = view
  const mergePrimary = view.primary === 'merge'
  const { setState, cancelAutoMerge, rebase, toggleDraft, requestChanges } = actions
  const busy = disabled || actions.busy
  const nextStep = () => {
    switch (step) {
      case 'reopen': return <Button disabled={busy} onClick={() => void setState('reopen')} variant="outline">{t('mergeRequest.menu.reopen')}</Button>
      case 'cancelAutoMerge': return <Button disabled={busy} onClick={() => void cancelAutoMerge()} variant="outline">{t('mergeRequest.autoMerge.cancel')}</Button>
      case 'rebase': return <Button disabled={busy} onClick={() => void rebase()} variant="outline">{t('mergeRequest.menu.rebase')}</Button>
      case 'markReady': return <Button disabled={busy} onClick={() => void toggleDraft()} variant="solid">{t('mergeRequest.draft.markReady')}</Button>
      case 'merge': return <Button disabled={busy} onClick={onOpenMerge} data-kind={mergePrimary ? 'primary' : 'secondary'} icon={<CallMergeRoundedIcon />} variant={mergePrimary ? 'solid' : 'outline'}>{readiness.canAutoMerge ? t('mergeRequest.mergeDialog.submitAuto') : t('mergeRequest.menu.merge')}</Button>
      case null: return null
    }
  }

  return (
    <>
      {opened && isReviewer ? <Button disabled={busy || !mergeRequest.projectPath} onClick={() => void requestChanges()} variant="outline">{t('mergeRequest.menu.requestChanges')}</Button> : null}
      {step ? <Tooltip describes content={step === 'markReady' ? t('mergeRequest.draft.readyMessage') : opened ? readiness.summary : ''}><span>{nextStep()}</span></Tooltip> : null}
      {view.menu.rebase || view.menu.toggleDraft || view.menu.close ? <Menu>
        <MenuTrigger><Button tone="neutral" disabled={busy} endIcon={<ExpandMoreRoundedIcon />}>{t('mergeRequest.menu.more')}</Button></MenuTrigger>
        <MenuPopup align="end" side="bottom">
          {view.menu.rebase ? [
            <MenuItem key="rebase" onClick={() => void rebase()}><MenuItemText primary={t('mergeRequest.menu.rebase')} secondary={mergeRequest.divergedCommitsCount ? t('mergeRequest.menu.behind', { count: mergeRequest.divergedCommitsCount }) : undefined} /></MenuItem>,
            <Divider className={styles.menuLine} key="divider-edit" />,
          ] : null}
          {view.menu.toggleDraft ? <MenuItem onClick={() => void toggleDraft()}>{mergeRequest.draft ? t('mergeRequest.draft.markReady') : t('mergeRequest.draft.markDraft')}</MenuItem> : null}
          {view.menu.toggleDraft && view.menu.close ? <Divider className={styles.menuLine} /> : null}
          {view.menu.close ? <MenuItem tone="danger" onClick={() => void setState('close')}>{t('mergeRequest.menu.close')}</MenuItem> : null}
        </MenuPopup>
      </Menu> : null}
    </>
  )
})

/** The merge state in the header's information line, for open MRs. */
export function MergeStatusText({ view, onOpen }: { view: MergeView; onOpen: () => void }) {
  if (!view.opened) return null
  const readiness = view.status
  const icon = readiness.tone === 'success' ? <CheckCircleOutlineRoundedIcon /> : readiness.tone === 'warning' ? <WarningAmberRoundedIcon /> : <InfoOutlinedIcon />
  // The icon tells mergeable, blocked and waiting apart at a glance; the reason is the tooltip, in words too where the
  // user is the one to clear it, and the merge dialog says what to do.
  return <Pressable aria-label={readiness.summary} className={styles.readiness} onClick={onOpen}><StateIcon icon={icon} label={readiness.summary} tone={readiness.tone === 'success' ? 'success' : readiness.tone === 'warning' ? 'warning' : 'neutral'} />{view.showReason ? <Meta aria-hidden>{readiness.summary}</Meta> : null}</Pressable>
}
