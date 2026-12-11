import { Button } from '../../ui/Button'
import place from '../../ui/place.module.css'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useState } from 'react'

import { Row } from '../../components/Row'
import { Menu, MenuItem, MenuPopup } from '../../ui/Menu'
import { Popover, PopoverPopup } from '../../ui/Popover'
import styles from './ProjectConditions.module.css'
import { useT } from '../../i18n/useT'
import type { GitLabUser } from '../../types/gitlab'
import { GroupSearchPicker, UserSearchPicker } from '../mergeRequests/SearchPickers'
import { ACCESS_NAMES, CONDITION_NAMES, contributorPatch, isSwitchCondition, type ProjectConditionKind, type ProjectFilterValues, VISIBILITY_NAMES } from './projectFilters'

/**
 * Edits one condition in a popover under its tag or the search field, or picks
 * the visibility or access level from a menu there, as the MR list's does. The editor renders inside the list's search form in the React
 * tree, so its own forms stop their submit from also submitting the search text.
 */
export function ProjectConditionEditor({ anchor, currentUser, kind, onApply, onClose, values }: {
  /** The tag or the field the editor opens under; without it the editor is closed. */
  anchor: HTMLElement | null
  currentUser: GitLabUser
  kind: ProjectConditionKind | null
  onApply: (patch: Partial<ProjectFilterValues>) => void
  onClose: () => void
  values: ProjectFilterValues
}) {
  const t = useT()
  const apply = (patch: Partial<ProjectFilterValues>) => {
    onApply(patch)
    onClose()
  }
  const label = kind ? t('project.editor.dialog', { condition: t(CONDITION_NAMES[kind]) }) : undefined
  const openChange = (open: boolean) => { if (!open) onClose() }
  if (kind === 'visibility' || kind === 'access') {
    return <Menu onOpenChange={openChange} open={anchor !== null}>
      <MenuPopup anchor={anchor} className={styles.choices} label={label} side="bottom" sideOffset={4}>
        {kind === 'visibility'
          ? (['public', 'internal', 'private'] as const).map((visibility) => <MenuItem key={visibility} onClick={() => apply({ visibility })} selected={values.visibility === visibility}>{t(VISIBILITY_NAMES[visibility])}</MenuItem>)
          : ['20', '30', '40', '50'].map((level) => <MenuItem key={level} onClick={() => apply({ minAccessLevel: level })} selected={values.minAccessLevel === level}>{t(ACCESS_NAMES[level])}</MenuItem>)}
      </MenuPopup>
    </Menu>
  }
  return <Popover onOpenChange={openChange} open={Boolean(anchor && kind)}>
    <PopoverPopup anchor={anchor} className={styles.editor} label={label} sideOffset={4}>
      {kind ? <EditorBody apply={apply} currentUser={currentUser} kind={kind} values={values} /> : null}
    </PopoverPopup>
  </Popover>
}

function EditorBody({ apply, currentUser, kind, values }: { apply: (patch: Partial<ProjectFilterValues>) => void; currentUser: GitLabUser; kind: Exclude<ProjectConditionKind, 'visibility' | 'access'>; values: ProjectFilterValues }) {
  const t = useT()
  if (kind === 'contributor') {
    const self = values.contributorId === currentUser.id
    return <Stack spacing={1}>
      <UserSearchPicker
        ariaLabel={t('project.editor.field', { condition: t(CONDITION_NAMES.contributor) })}
        autoFocus
        label={t(CONDITION_NAMES.contributor)}
        onChange={(id, label) => { if (id) apply(contributorPatch(id, label)) }}
        selectedName={values.contributorId && !self ? values.contributorName : undefined}
        value={self ? '' : values.contributorId}
      />
      <Button onClick={() => apply(contributorPatch(currentUser.id, currentUser.name))} kind={self ? 'primary' : 'secondary'} className={place.alignStart}>{t('project.editor.self')}</Button>
      <Typography color="textSecondary" variant="caption">{t('project.editor.contributorHelper')}</Typography>
    </Stack>
  }
  if (kind === 'group') {
    // Neither filter is available in a group's list.
    return <GroupSearchPicker ariaLabel={t('project.editor.field', { condition: t(CONDITION_NAMES.group) })} autoFocus label={t(CONDITION_NAMES.group)} onChange={(groupId, groupPath) => { if (groupId) apply({ activityAfter: '', activityBefore: '', groupId, groupPath, language: '' }) }} selectedPath={values.groupPath || undefined} value={values.groupId} />
  }
  if (kind === 'activity') return <ActivityEditor apply={apply} values={values} />
  if (isSwitchCondition(kind)) return null
  return <TextEditor apply={apply} field={kind} values={values} />
}

function TextEditor({ apply, field, values }: { apply: (patch: Partial<ProjectFilterValues>) => void; field: 'topics' | 'language'; values: ProjectFilterValues }) {
  const t = useT()
  const [value, setValue] = useState(values[field])
  return <Row component="form" align="top" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); apply({ [field]: value.trim() }) }} spacing={1}>
    <TextField autoFocus fullWidth helperText={t(field === 'topics' ? 'project.editor.topicsHelper' : 'project.editor.languageHelper')} label={t(CONDITION_NAMES[field])} onChange={(event) => setValue(event.target.value)} slotProps={{ htmlInput: { 'aria-label': t('project.editor.field', { condition: t(CONDITION_NAMES[field]) }) } }} value={value} />
    <Button disabled={!value.trim()} type="submit" kind="primary">{t('project.editor.apply')}</Button>
  </Row>
}

function ActivityEditor({ apply, values }: { apply: (patch: Partial<ProjectFilterValues>) => void; values: ProjectFilterValues }) {
  const t = useT()
  const [after, setAfter] = useState(values.activityAfter)
  const [before, setBefore] = useState(values.activityBefore)
  const reversed = Boolean(after && before && after > before)
  return <Stack component="form" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); apply({ activityAfter: after, activityBefore: before }) }} spacing={1}>
    <Row spacing={1}>
      <TextField autoFocus label={t('project.editor.activityFrom')} onChange={(event) => setAfter(event.target.value)} slotProps={{ htmlInput: { 'aria-label': t('project.editor.activityFromAria') }, inputLabel: { shrink: true } }} type="date" value={after} />
      <TextField error={reversed} label={t('project.editor.activityTo')} onChange={(event) => setBefore(event.target.value)} slotProps={{ htmlInput: { 'aria-label': t('project.editor.activityToAria') }, inputLabel: { shrink: true } }} type="date" value={before} />
    </Row>
    <Button disabled={(!after && !before) || reversed} kind="primary" className={place.alignEnd} type="submit">{t('project.editor.apply')}</Button>
  </Stack>
}
