import { useMemo, useState } from 'react'

import { labelSwatch } from '../../components/LabelSwatch'
import { useAction } from '../../components/useAction'
import { useT } from '../../i18n/useT'
import type { GitLabLabel, LabelsQuery, MergeRequest, Milestone, MilestonesQuery } from '../../types/gitlab'
import { Button } from '../../ui/Button'
import { Combobox } from '../../ui/Combobox'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Field, FieldLabel } from '../../ui/Field'
import { Chip, Tag } from '../../ui/Tag'
import { Body, Hint, Meta } from '../../ui/Text'
import { useConnection } from '../connections/connectionContext'
import { useDebouncedValue } from '../shared/useDebouncedValue'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import styles from './MergeRequestDetailDialogs.module.css'
import { SaveFailure } from './SaveFailure'

/** Adds and removes labels of the merge request. */
export function LabelsDialog({ disabled, error, mergeRequest, onClose, onSave }: { disabled: boolean; error: string | null; mergeRequest: MergeRequest; onClose: () => void; onSave: (add: string[], remove: string[]) => Promise<boolean> }) {
  const t = useT()
  const { session } = useConnection()
  // Only what the user changes from this starting point is sent.
  const [initial] = useState(() => mergeRequest.labels ?? [])
  const [selected, setSelected] = useState<string[]>(initial)
  const [searchText, setSearchText] = useState('')
  const search = useDebouncedValue(searchText.trim())
  const { busy: saving, run: saveOnce } = useAction()
  const [failed, setFailed] = useState(false)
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
      setFailed(false)
      if (await onSave(add, remove)) onClose()
      else setFailed(true)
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
              renderChip={(name, { key, ...chipProps }) => <Chip key={key} {...chipProps} icon={labelSwatch(known.get(name)?.color)} removeLabel={t('mergeRequest.labelsDialog.remove', { name })}>{name}</Chip>}
              renderItem={(name) => {
                const label = known.get(name)
                return <div className={styles.option}><Tag icon={labelSwatch(label?.color)}>{name}</Tag>{label?.description ? <Meta>{label.description}</Meta> : null}</div>
              }}
              serverFiltered
              value={selected}
            />
          </Field>
          <Hint as="span">{t('mergeRequest.labelsDialog.hint')}</Hint>
          {failed ? <SaveFailure error={error} label={t('mergeRequest.labelsDialog.label')} /> : null}
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={busy || (!add.length && !remove.length)} onClick={() => void save()} variant="solid">{saving ? t('mergeRequest.common.saving') : t('mergeRequest.common.save')}</Button>
      </DialogActions>
    </Dialog>
  )
}

/** Picks the merge request's milestone. */
export function MilestoneDialog({ disabled, error, mergeRequest, onClose, onSave }: { disabled: boolean; error: string | null; mergeRequest: MergeRequest; onClose: () => void; onSave: (milestoneId: string | null, expectedMilestoneId: string | null) => Promise<boolean> }) {
  const t = useT()
  const { session } = useConnection()
  const [initial] = useState<Milestone | null>(mergeRequest.milestone ?? null)
  const [selected, setSelected] = useState<Milestone | null>(initial)
  const [searchText, setSearchText] = useState('')
  const search = useDebouncedValue(searchText.trim())
  const { busy: saving, run: saveOnce } = useAction()
  const [failed, setFailed] = useState(false)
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
      setFailed(false)
      if (await onSave(selected?.id ?? null, initial?.id ?? null)) onClose()
      else setFailed(true)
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
          {failed ? <SaveFailure error={error} label={t('mergeRequest.milestoneDialog.label')} /> : null}
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={busy || unchanged} onClick={() => void save()} variant="solid">{saving ? t('mergeRequest.common.saving') : selected || !initial ? t('mergeRequest.common.save') : t('mergeRequest.milestoneDialog.remove')}</Button>
      </DialogActions>
    </Dialog>
  )
}
