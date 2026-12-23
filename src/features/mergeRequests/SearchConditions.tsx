import { Button } from '../../ui/Button'
import { Field, FieldDescription, FieldLabel } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { type RefObject, useState } from 'react'

import { useT } from '../../i18n/useT'
import type { MergeRequestState } from '../../types/gitlab'
import { CONDITION_NAMES, STATE_NAMES, type ConditionKind } from './conditionNames'
import { toDateInputValue } from './mergeRequestSearch'
import { GroupSearchPicker, ProjectSearchPicker, UserSearchPicker } from './SearchPickers'
import { Row } from '../../ui/Row'
import { Menu, MenuItem, MenuPopup } from '../../ui/Menu'
import { Popover, PopoverPopup } from '../../ui/Popover'
import styles from './SearchConditions.module.css'

export interface ConditionValues {
  state: MergeRequestState
  reviewer: string
  assignee: string
  authorId: string
  labels: string
  sourceBranch: string
  targetBranch: string
  updatedAfter: string
  updatedBefore: string
  projectId: string
  groupId: string
}

/**
 * Edits one condition in a popover under the tag or the add button, or picks the
 * state from a menu there. A choice from a list applies at once; typed values
 * apply with Enter or 「適用」.
 * `label` names the chosen person, project or group for its tag. The editor
 * renders inside the list's search form in the React tree, so its own forms
 * stop their submit from also submitting the search text.
 */
export function ConditionEditor({ anchor, returnFocus, currentUserId, groupPath, kind, nameOf, onApply, onClose, values }: {
  /** The tag or the field the editor opens under; without it the editor is closed. */
  anchor: HTMLElement | null
  returnFocus: RefObject<HTMLElement | null>
  currentUserId: string
  /** The full path of the selected group, when known. */
  groupPath?: string
  kind: ConditionKind | null
  /** The name of the chosen person or project, when known. */
  nameOf?: (kind: 'reviewer' | 'assignee' | 'author' | 'project', id: string) => string | undefined
  onApply: (patch: Partial<ConditionValues>, label?: string) => void
  onClose: () => void
  values: ConditionValues
}) {
  const t = useT()
  const apply = (patch: Partial<ConditionValues>, label?: string) => {
    onApply(patch, label)
    onClose()
  }
  const label = kind ? t('mrList.editor.dialog', { condition: t(CONDITION_NAMES[kind]) }) : undefined
  const openChange = (open: boolean) => { if (!open) onClose() }
  if (kind === 'state') {
    return <Menu onOpenChange={openChange} open={anchor !== null}>
      <MenuPopup anchor={anchor} className={styles.choices} label={label} side="bottom" sideOffset={4}>
        {(['opened', 'merged', 'closed', 'all'] as const).map((state) => <MenuItem key={state} onClick={() => apply({ state })} selected={values.state === state}>{t(STATE_NAMES[state])}</MenuItem>)}
      </MenuPopup>
    </Menu>
  }
  return <Popover returnFocus={returnFocus} onOpenChange={openChange} open={Boolean(anchor && kind)}>
    <PopoverPopup anchor={anchor} className={styles.editor} label={label} sideOffset={4}>
      {kind ? <EditorBody apply={apply} currentUserId={currentUserId} groupPath={groupPath} kind={kind} nameOf={nameOf} values={values} /> : null}
    </PopoverPopup>
  </Popover>
}

function EditorBody({ apply, currentUserId, groupPath, kind, nameOf, values }: {
  apply: (patch: Partial<ConditionValues>, label?: string) => void
  currentUserId: string
  groupPath?: string
  kind: Exclude<ConditionKind, 'state'>
  nameOf?: (kind: 'reviewer' | 'assignee' | 'author' | 'project', id: string) => string | undefined
  values: ConditionValues
}) {
  const t = useT()
  if (kind === 'reviewer' || kind === 'assignee' || kind === 'author') {
    const field = kind === 'author' ? 'authorId' : kind
    const self = kind === 'author' ? currentUserId : 'self'
    const current = values[field]
    return <div className={styles.fields}>
      <UserSearchPicker
        ariaLabel={t('mrList.editor.field', { condition: t(CONDITION_NAMES[kind]) })}
        autoFocus
        label={t(CONDITION_NAMES[kind])}
        onChange={(id, label) => { if (id) apply({ [field]: id }, label) }}
        selectedName={current && current !== self ? nameOf?.(kind, current) : undefined}
        value={current === self ? '' : current}
      />
      <Button onClick={() => apply({ [field]: self })} variant={current === self ? 'solid' : 'outline'} className={styles.alignStart}>{t('mrList.editor.self')}</Button>
    </div>
  }
  if (kind === 'project') {
    return <ProjectSearchPicker ariaLabel={t('mrList.editor.field', { condition: t(CONDITION_NAMES.project) })} autoFocus label={t(CONDITION_NAMES.project)} onChange={(id, label) => { if (id) apply({ groupId: '', projectId: id }, label) }} selectedName={values.projectId ? nameOf?.('project', values.projectId) : undefined} value={values.projectId} />
  }
  if (kind === 'group') {
    return <GroupSearchPicker ariaLabel={t('mrList.editor.field', { condition: t(CONDITION_NAMES.group) })} autoFocus label={t(CONDITION_NAMES.group)} onChange={(id, fullPath) => { if (id) apply({ groupId: id, projectId: '' }, fullPath) }} selectedPath={groupPath} value={values.groupId} />
  }
  if (kind === 'updated') return <UpdatedEditor apply={apply} values={values} />
  return <TextEditor apply={apply} kind={kind} values={values} />
}

const TEXT_FIELDS = {
  labels: { field: 'labels', helper: 'mrList.editor.labelsHelper' },
  sourceBranch: { field: 'sourceBranch', helper: 'mrList.editor.branchHelper' },
  targetBranch: { field: 'targetBranch', helper: 'mrList.editor.branchHelper' },
} as const

function TextEditor({ apply, kind, values }: { apply: (patch: Partial<ConditionValues>) => void; kind: keyof typeof TEXT_FIELDS; values: ConditionValues }) {
  const t = useT()
  const { field, helper } = TEXT_FIELDS[kind]
  const [value, setValue] = useState(values[field])
  return <Row as="form" align="top" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); apply({ [field]: value.trim() }) }} gap={8}>
    <Field><FieldLabel accessibleName={t('mrList.editor.field', { condition: t(CONDITION_NAMES[kind]) })}>{t(CONDITION_NAMES[kind])}</FieldLabel><Input autoFocus onValueChange={setValue} value={value} /><FieldDescription>{t(helper)}</FieldDescription></Field>
    <Button disabled={!value.trim()} type="submit" variant="solid">{t('mrList.editor.apply')}</Button>
  </Row>
}

function UpdatedEditor({ apply, values }: { apply: (patch: Partial<ConditionValues>) => void; values: ConditionValues }) {
  const t = useT()
  const [after, setAfter] = useState(toDateInputValue(values.updatedAfter))
  const [before, setBefore] = useState(toDateInputValue(values.updatedBefore))
  return <form className={styles.fields} onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); apply({ updatedAfter: after, updatedBefore: before }) }}>
    <Row gap={8}>
      <Field><FieldLabel accessibleName={t('mrList.editor.updatedFromAria')}>{t('mrList.editor.updatedFrom')}</FieldLabel><Input autoFocus onValueChange={setAfter} type="date" value={after} /></Field>
      <Field><FieldLabel accessibleName={t('mrList.editor.updatedToAria')}>{t('mrList.editor.updatedTo')}</FieldLabel><Input onValueChange={setBefore} type="date" value={before} /></Field>
    </Row>
    <Button disabled={!after && !before} variant="solid" className={styles.alignEnd} type="submit">{t('mrList.editor.apply')}</Button>
  </form>
}
