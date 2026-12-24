import { useDismiss } from '../app/commands/useCommands'
import { useRovingList } from '../app/commands/useRovingList'
import { isComposing } from '../lib/eventTargets'
import KeyboardReturnRoundedIcon from '../ui/icons/KeyboardReturnRounded'
import SearchRoundedIcon from '../ui/icons/SearchRounded'
import { Tag, Chip } from '../ui/Tag'
import { IconButton } from '../ui/IconButton'
import { ConditionInput } from './ConditionInput'
import { useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent, MouseEvent, RefObject } from 'react'

import { SuggestionList } from '../ui/SuggestionList'
import { suggestionId } from '../ui/suggestionIds'
import styles from './ConditionSearchField.module.css'

/** An applied condition, shown as a tag in the field: the tag opens its editor, ✕ removes it. */
export type ConditionTag = {
  key: string
  label: string
  code?: boolean
  onOpen?: (event: MouseEvent<HTMLElement>) => void
} & (
  /** A fixed tag, such as the list's own project, neutral in colour. */
  | { onRemove?: undefined; removeLabel?: string }
  /** The name of the ✕ button, which has no text of its own. */
  | { onRemove: () => void; removeLabel: string }
)

/** Conditions that can be added, listed under the field when it is clicked or on Down or Up. */
interface ConditionMenu<Kind extends string> {
  id: string
  label: string
  title: string
  options: readonly { kind: Kind; label: string }[]
  onChoose: (kind: Kind, anchor: HTMLElement) => void
}

interface ConditionSearchFieldProps<Kind extends string> {
  appliedLabel?: string
  inputRef: RefObject<HTMLInputElement | null>
  label: string
  /** Without it the field is a plain search box. */
  menu?: ConditionMenu<Kind>
  onChange: (value: string) => void
  placeholder: string
  readOnly?: boolean
  submitLabel: string
  submitTooltip: string
  tags?: readonly ConditionTag[]
  value: string
}

/** The search field of a list: a word, applied conditions as tags inside it, and a menu of conditions to add. Goes inside the list's form. */
export function ConditionSearchField<Kind extends string>({ appliedLabel, inputRef, label, menu, onChange, placeholder, readOnly, submitLabel, submitTooltip, tags = [], value }: ConditionSearchFieldProps<Kind>) {
  const fieldRef = useRef<HTMLDivElement>(null)
  // Whether the options are listed, and the one highlighted, or -1. The focus stays in the field throughout.
  const [opened, setOpened] = useState<{ active: number } | null>(null)
  const count = menu?.options.length ?? 0
  const open = (active: number) => {
    if (fieldRef.current && count) setOpened({ active })
  }
  const choose = (index: number) => {
    const option = menu?.options[index]
    setOpened(null)
    if (menu && option && fieldRef.current) menu.onChoose(option.kind, fieldRef.current)
  }
  // The options close when the focus leaves the field.
  const closeOnBlur = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null
    if (next && fieldRef.current?.contains(next)) return
    setOpened(null)
  }
  useDismiss(() => setOpened(null), { when: !!opened, scope: fieldRef })
  const nextOption = useRovingList(menu?.options ?? [], opened?.active ?? -1)
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (isComposing(event)) {
      // A composing Enter can still trigger implicit submission of the enclosing form.
      if (event.key === 'Enter') event.preventDefault()
      return
    }
    if (event.key === 'Backspace' && !value) {
      // With no text left, each press removes the last tag that can go. A held key stops at the text, so erasing a word keeps the conditions.
      const last = event.repeat ? undefined : tags.filter((tag) => tag.onRemove).at(-1)
      if (!last) return
      event.preventDefault()
      setOpened(null)
      last.onRemove?.()
      return
    }
    if (!menu) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const active = nextOption(event.key, true)
      if (!opened) open(active)
      else setOpened({ active })
    } else if (event.key === 'Enter' && opened && opened.active >= 0) {
      // Enter chooses the highlighted option instead of searching.
      event.preventDefault()
      choose(opened.active)
    }
  }
  return <>
    {/* Clicking the field, but not a tag in it, lists the conditions that can be added. */}
    <div onClick={menu ? (event) => { if (!opened && !(event.target as Element).closest('[data-tag], button')) open(-1) } : undefined} ref={fieldRef}>
      <ConditionInput
        ref={inputRef}
        onValueChange={(value) => {
          setOpened(null)
          onChange(value)
        }}
        placeholder={placeholder}
        // A text field that lists the conditions to add under it: a combobox with a listbox.
        role={menu ? 'combobox' : undefined}
        aria-activedescendant={menu && opened && opened.active >= 0 ? suggestionId(menu.id, opened.active) : undefined}
        aria-controls={menu && opened ? menu.id : undefined}
        aria-expanded={menu ? Boolean(opened) : undefined}
        aria-label={label}
        readOnly={menu ? readOnly : undefined}
        onBlur={menu ? closeOnBlur : undefined}
        onKeyDown={onKeyDown}
        leading={<SearchRoundedIcon className={styles.searchIcon} />}
        conditions={tags.length ? <div aria-label={appliedLabel} role="group" className={styles.tags}>
              {tags.map((tag) => tag.onRemove
                ? <Chip key={tag.key} mono={tag.code} onClick={tag.onOpen} onRemove={tag.onRemove} removeLabel={tag.removeLabel} tone="primary">{tag.label}</Chip>
                : tag.onOpen ? <Chip key={tag.key} mono={tag.code} onClick={tag.onOpen}>{tag.label}</Chip>
                  : <Tag key={tag.key} mono={tag.code}>{tag.label}</Tag>)}
            </div> : null}
        trailing={<IconButton label={submitLabel} type="submit" tooltip={submitTooltip}><KeyboardReturnRoundedIcon /></IconButton>}
        value={value}
      />
    </div>
    {menu ? <SuggestionList
      activeIndex={opened?.active ?? -1}
      anchor={fieldRef}
      heading={menu.title}
      id={menu.id}
      label={menu.label}
      onChoose={choose}
      onDismiss={() => setOpened(null)}
      open={Boolean(opened)}
      options={menu.options.map(({ kind, label: optionLabel }) => ({ key: kind, label: optionLabel }))}
    /> : null}
  </>
}
