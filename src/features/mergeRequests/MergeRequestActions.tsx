import { isComposing } from '../../lib/eventTargets'
import CallMergeRoundedIcon from '../../ui/icons/CallMergeRounded'
import CheckCircleOutlineRoundedIcon from '../../ui/icons/CheckCircleOutlineRounded'
import ExpandMoreRoundedIcon from '../../ui/icons/ExpandMoreRounded'
import InfoOutlinedIcon from '../../ui/icons/InfoOutlined'
import WarningAmberRoundedIcon from '../../ui/icons/WarningAmberRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Pressable } from '../../ui/Pressable'
import styles from './MergeRequestActions.module.css'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { MenuItemText } from '../../ui/MenuItemText'
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '../../ui/Menu'
import { Combobox } from '../../ui/Combobox'
import { Field, FieldLabel } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { Tooltip } from '../../ui/Tooltip'
import { memo, useMemo, useState } from 'react'

import { labelSwatch } from '../../components/LabelSwatch'
import { Tag } from '../../ui/Tag'
import { StateIcon } from '../../components/StateIcon'
import { useT } from '../../i18n/useT'
import type { GitLabLabel, LabelsQuery, MergeRequest, Milestone, MilestonesQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { useDebouncedValue } from '../shared/useDebouncedValue'
import { Divider } from '../../ui/Surface'
import { Body, Hint, Meta } from '../../ui/Text'
import type { MergeView } from './mergeActions'
import type { MergeActions } from './useMergeActions'
import { useAction } from '../../components/useAction'

type Editor = 'title' | 'labels' | 'milestone' | null

export interface MergeRequestActionsProps {
  mergeRequest: MergeRequest
  disabled: boolean
  view: MergeView
  actions: MergeActions
  onOpenMerge: () => void
}

/**
 * The MR's operations beside the header's approve button: request changes and
 * the step that moves the MR on (the way to the merge panel, cancelling auto-merge, rebase or reopen) as
 * buttons, then a menu for rebase on demand, title, Draft, labels, milestone
 * and close. Each write is sent once with what the user saw, so GitLab refuses
 * it when the MR changed meanwhile.
 */
/** Memoized: the MR page renders on every file or tab switch, the actions only when the MR or the lock changes. */
export const MergeRequestActions = memo(function MergeRequestActions({ actions, disabled, mergeRequest, onOpenMerge, view }: MergeRequestActionsProps) {
  const t = useT()
  const [editor, setEditor] = useState<Editor>(null)
  const { status: readiness, opened, isReviewer, mergePrimary } = view
  const { run, setState, cancelAutoMerge, rebase, toggleDraft, requestChanges } = actions
  const busy = disabled || actions.busy
  const target = { iid: mergeRequest.iid, projectId: mergeRequest.projectId }
  const step = view.primary === 'merge' ? 'merge' : view.secondary
  const nextStep = () => {
    switch (step) {
      case 'reopen': return <Button disabled={busy} onClick={() => void setState('reopen')} kind="secondary">{t('mergeRequest.menu.reopen')}</Button>
      case 'cancelAutoMerge': return <Button disabled={busy} onClick={() => void cancelAutoMerge()} kind="secondary">{t('mergeRequest.autoMerge.cancel')}</Button>
      case 'rebase': return <Button disabled={busy} onClick={() => void rebase()} kind="secondary">{t('mergeRequest.menu.rebase')}</Button>
      case 'merge': return <Button disabled={busy} onClick={onOpenMerge} data-kind={mergePrimary ? 'primary' : 'secondary'} icon={<CallMergeRoundedIcon />} kind={mergePrimary ? 'primary' : 'secondary'}>{readiness.canAutoMerge ? t('mergeRequest.mergeDialog.submitAuto') : t('mergeRequest.menu.merge')}</Button>
      case null: return null
    }
  }

  return (
    <>
      {opened && isReviewer ? <Button disabled={busy || !mergeRequest.projectPath} onClick={() => void requestChanges()} kind="secondary">{t('mergeRequest.menu.requestChanges')}</Button> : null}
      {step ? <Tooltip describes content={opened ? readiness.summary : ''}><span>{nextStep()}</span></Tooltip> : null}
      <Menu>
        <MenuTrigger><Button kind="neutral" disabled={busy} endIcon={<ExpandMoreRoundedIcon />}>{t('mergeRequest.menu.more')}</Button></MenuTrigger>
        <MenuPopup align="end" side="bottom">
          {view.menu.rebase ? [
            <MenuItem key="rebase" onClick={() => void rebase()}><MenuItemText primary={t('mergeRequest.menu.rebase')} secondary={mergeRequest.divergedCommitsCount ? t('mergeRequest.menu.behind', { count: mergeRequest.divergedCommitsCount }) : undefined} /></MenuItem>,
            <Divider className={styles.menuLine} key="divider-edit" />,
          ] : null}
          <MenuItem onClick={() => setEditor('title')}>{t('mergeRequest.menu.editTitle')}</MenuItem>
          {view.menu.toggleDraft ? <MenuItem onClick={() => void toggleDraft()}>{mergeRequest.draft ? t('mergeRequest.draft.markReady') : t('mergeRequest.draft.markDraft')}</MenuItem> : null}
          <MenuItem onClick={() => setEditor('labels')}>{t('mergeRequest.menu.editLabels')}</MenuItem>
          <MenuItem onClick={() => setEditor('milestone')}>{t('mergeRequest.menu.changeMilestone')}</MenuItem>
          {opened ? <Divider className={styles.menuLine} /> : null}
          {view.menu.close ? <MenuItem danger onClick={() => void setState('close')}>{t('mergeRequest.menu.close')}</MenuItem> : null}
        </MenuPopup>
      </Menu>
      {editor === 'title' ? <TitleDialog disabled={busy} mergeRequest={mergeRequest} onClose={() => setEditor(null)} onSave={(title, expectedTitle) => run({ ...target, expectedTitle, kind: 'setTitle', title }, t('mergeRequest.titleDialog.saved'))} /> : null}
      {editor === 'labels' ? <LabelsDialog disabled={busy} mergeRequest={mergeRequest} onClose={() => setEditor(null)} onSave={(addLabels, removeLabels) => run({ ...target, addLabels, kind: 'setLabels', removeLabels }, t('mergeRequest.labelsDialog.saved'))} /> : null}
      {editor === 'milestone' ? <MilestoneDialog disabled={busy} mergeRequest={mergeRequest} onClose={() => setEditor(null)} onSave={(milestoneId, expectedMilestoneId) => run({ ...target, expectedMilestoneId, kind: 'setMilestone', milestoneId }, t('mergeRequest.milestoneDialog.saved'))} /> : null}
    </>
  )
})

/** The merge state in the header's information line, for open MRs. */
export function MergeStatusText({ view, onOpen }: { view: MergeView; onOpen: () => void }) {
  if (!view.opened) return null
  const readiness = view.status
  const icon = readiness.tone === 'success' ? <CheckCircleOutlineRoundedIcon fontSize="inherit" /> : readiness.tone === 'warning' ? <WarningAmberRoundedIcon fontSize="inherit" /> : <InfoOutlinedIcon fontSize="inherit" />
  // The icon tells mergeable, blocked and waiting apart at a glance; the reason is the tooltip, and the panel says what to do.
  return <Pressable aria-label={readiness.summary} className={styles.readiness} onClick={onOpen}><StateIcon icon={icon} label={readiness.summary} tone={readiness.tone === 'success' ? 'success' : readiness.tone === 'warning' ? 'warning' : 'neutral'} /></Pressable>
}

function TitleDialog({ disabled, mergeRequest, onClose, onSave }: { disabled: boolean; mergeRequest: MergeRequest; onClose: () => void; onSave: (title: string, expectedTitle: string) => Promise<boolean> }) {
  const t = useT()
  const [expected] = useState(mergeRequest.title)
  const [title, setTitle] = useState(mergeRequest.title)
  const { busy: saving, run: saveOnce } = useAction()
  const trimmed = title.trim()
  const busy = disabled || saving
  const save = async () => {
    if (busy || !trimmed || trimmed === expected) return
    return await saveOnce(async () => {
      if (await onSave(trimmed, expected)) onClose()
    })
  }
  return (
    <Dialog dismissible={!saving} onOpenChange={onClose} open>
      <DialogTitle>{t('mergeRequest.titleDialog.title')}</DialogTitle>
      <DialogBody>
        <div className={styles.dialogBody}>
          <Field><FieldLabel>{t('mergeRequest.titleDialog.label')}</FieldLabel><Input autoFocus disabled={busy} onChange={(event) => setTitle(event.target.value.replace(/[\r\n]+/gu, ' '))} onKeyDown={(event) => { if (event.key === 'Enter' && !isComposing(event)) { event.preventDefault(); void save() } }} maxLength={255} value={title} /></Field>
          <Hint as="span">{t('mergeRequest.titleDialog.draftHint')}</Hint>
          {mergeRequest.title !== expected ? <Alert tone="warning">{t('mergeRequest.titleDialog.changed')}</Alert> : null}
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={busy || !trimmed || trimmed === expected} onClick={() => void save()} kind="primary">{saving ? t('mergeRequest.common.saving') : t('mergeRequest.common.save')}</Button>
      </DialogActions>
    </Dialog>
  )
}

function LabelsDialog({ disabled, mergeRequest, onClose, onSave }: { disabled: boolean; mergeRequest: MergeRequest; onClose: () => void; onSave: (add: string[], remove: string[]) => Promise<boolean> }) {
  const t = useT()
  const { session } = useConnection()
  // Only what the user changes from this starting point is sent.
  const [initial] = useState(() => mergeRequest.labels ?? [])
  const [selected, setSelected] = useState<string[]>(initial)
  const [searchText, setSearchText] = useState('')
  const search = useDebouncedValue(searchText.trim())
  const { busy: saving, run: saveOnce } = useAction()
  const query = useMemo<LabelsQuery>(() => ({ kind: 'labels', page: 1, projectId: mergeRequest.projectId, search }), [mergeRequest.projectId, search])
  const result = useGitLabQuery<LabelsQuery>(session?.id ?? null, query)
  // The first unfiltered page also colours the chosen labels while a search shows others.
  const allQuery = useMemo<LabelsQuery>(() => ({ kind: 'labels', page: 1, projectId: mergeRequest.projectId, search: '' }), [mergeRequest.projectId])
  const all = useGitLabQuery<LabelsQuery>(session?.id ?? null, allQuery)
  const known = new Map<string, GitLabLabel>([...all.data ?? [], ...result.data ?? []].map((label) => [label.name, label]))
  const options = (result.data ?? []).map((label) => label.name)
  const add = selected.filter((label) => !initial.includes(label))
  const remove = initial.filter((label) => !selected.includes(label))
  const busy = disabled || saving
  const save = async () => {
    if (busy || (!add.length && !remove.length)) return
    return await saveOnce(async () => {
      if (await onSave(add, remove)) onClose()
    })
  }
  return (
    <Dialog dismissible={!saving} onOpenChange={onClose} open>
      <DialogTitle>{t('mergeRequest.labelsDialog.title')}</DialogTitle>
      <DialogBody>
        <div className={styles.dialogBody}>
          <Field><FieldLabel>{t('mergeRequest.labelsDialog.label')}</FieldLabel>
            <Combobox<string>
              autoFocus
              disabled={busy}
              emptyText={result.error ? t('mergeRequest.labelsDialog.loadFailed') : t('mergeRequest.common.noOptions')}
              hideSelected
              items={options}
              loading={result.loading || result.refreshing}
              loadingText={t('mergeRequest.common.searching')}
              multiple
              onInputValueChange={(value) => setSearchText(value)}
              onValueChange={(labels) => setSelected(labels)}
              placeholder={t('mergeRequest.labelsDialog.placeholder')}
              renderChip={(name, { key, ...chipProps }) => <Tag key={key} {...chipProps} icon={labelSwatch(known.get(name)?.color)} label={name} removeLabel={t('mergeRequest.labelsDialog.remove', { name })} />}
              renderItem={(name) => {
                const label = known.get(name)
                return <div className={styles.option}><Tag icon={labelSwatch(label?.color)} label={name} />{label?.description ? <Meta>{label.description}</Meta> : null}</div>
              }}
              serverFiltered
              value={selected}
            />
          </Field>
          <Hint as="span">{t('mergeRequest.labelsDialog.hint')}</Hint>
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={busy || (!add.length && !remove.length)} onClick={() => void save()} kind="primary">{saving ? t('mergeRequest.common.saving') : t('mergeRequest.common.save')}</Button>
      </DialogActions>
    </Dialog>
  )
}

function MilestoneDialog({ disabled, mergeRequest, onClose, onSave }: { disabled: boolean; mergeRequest: MergeRequest; onClose: () => void; onSave: (milestoneId: string | null, expectedMilestoneId: string | null) => Promise<boolean> }) {
  const t = useT()
  const { session } = useConnection()
  const [initial] = useState<Milestone | null>(mergeRequest.milestone ?? null)
  const [selected, setSelected] = useState<Milestone | null>(initial)
  const [searchText, setSearchText] = useState('')
  const search = useDebouncedValue(searchText.trim())
  const { busy: saving, run: saveOnce } = useAction()
  const query = useMemo<MilestonesQuery>(() => ({ kind: 'milestones', page: 1, projectId: mergeRequest.projectId, search }), [mergeRequest.projectId, search])
  const result = useGitLabQuery<MilestonesQuery>(session?.id ?? null, query)
  const options = [...(result.data ?? [])]
  // A closed milestone is not offered but can still be the current one.
  if (selected && !options.some((milestone) => milestone.id === selected.id)) options.unshift(selected)
  const unchanged = (selected?.id ?? null) === (initial?.id ?? null)
  const busy = disabled || saving
  const save = async () => {
    if (busy || unchanged) return
    return await saveOnce(async () => {
      if (await onSave(selected?.id ?? null, initial?.id ?? null)) onClose()
    })
  }
  return (
    <Dialog dismissible={!saving} onOpenChange={onClose} open>
      <DialogTitle>{t('mergeRequest.milestoneDialog.title')}</DialogTitle>
      <DialogBody>
        <div className={styles.dialogBody}>
          <Field><FieldLabel>{t('mergeRequest.milestoneDialog.label')}</FieldLabel>
            <Combobox<Milestone>
              autoFocus
              disabled={busy}
              emptyText={result.error ? t('mergeRequest.milestoneDialog.loadFailed') : t('mergeRequest.common.noOptions')}
              isItemEqualToValue={(option, value) => option.id === value.id}
              itemKey={(milestone) => milestone.id}
              itemToString={(milestone) => milestone.title}
              items={options}
              loading={result.loading || result.refreshing}
              loadingText={t('mergeRequest.common.searching')}
              onInputValueChange={(value) => setSearchText(value)}
              onValueChange={(milestone) => setSelected(milestone)}
              placeholder={t('mergeRequest.common.none')}
              renderItem={(milestone) => <div className={styles.option}><Body>{milestone.title}</Body>{milestone.dueDate ? <Meta>{t('mergeRequest.milestoneDialog.due', { date: milestone.dueDate })}</Meta> : null}</div>}
              serverFiltered
              value={selected}
            />
          </Field>
          <Hint as="span">{t('mergeRequest.milestoneDialog.hint')}</Hint>
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={busy || unchanged} onClick={() => void save()} kind="primary">{saving ? t('mergeRequest.common.saving') : selected ? t('mergeRequest.common.save') : t('mergeRequest.milestoneDialog.remove')}</Button>
      </DialogActions>
    </Dialog>
  )
}
