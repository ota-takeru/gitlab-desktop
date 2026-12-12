import { Select as BaseSelect } from '@base-ui/react/select'
import type { ReactNode } from 'react'
import { InField } from './Field'
import fieldStyles from './Field.module.css'
import { useField } from './fieldParts'
import { FieldOutline } from './FieldOutline'
import ArrowDropDownIcon from './icons/ArrowDropDown'
import { frame } from './lines'
import menuStyles from './Menu.module.css'
import { MenuGroupLabel } from './MenuGroupLabel'
import styles from './Select.module.css'

/*
 * A pull-down that chooses one of its items (docs/base-ui-target-api.md, Select): Base UI's Select, its trigger in
 * the app's field frame and its list drawn as the app's menus are (Menu.module.css), as MUI's Select opened a Menu.
 * Base UI's Select gets the items, and its Value shows the label of the chosen one. Inside a Field
 * (src/ui/Field.tsx) its FieldLabel names it, and its className goes on the frame; outside one, `label` names it,
 * and its className goes on the Field of its own.
 */

export interface SelectOption<Value extends string> {
  value: Value
  /** The item's row in the list, and what the closed pull-down shows while it is chosen. */
  label: ReactNode
  /** In the code font, such as a branch name; the closed pull-down shows it in the body font. */
  mono?: boolean
  /** What the closed pull-down shows while the item is chosen, when it differs from the item's row. */
  selectedLabel?: ReactNode
  /** The language of the label, such as a language's own name. */
  lang?: string
}

/** Items under a small heading in the list. */
export interface SelectGroup<Value extends string> {
  label: ReactNode
  items: readonly SelectOption<Value>[]
}

export interface SelectProps<Value extends string> {
  value: Value
  onValueChange: (value: Value) => void
  items: readonly (SelectOption<Value> | SelectGroup<Value>)[]
  /** field (default): framed like an Input. pill: on the pane's own surface, beside switches and chips. */
  appearance?: 'field' | 'pill'
  /** 28 px, for a toolbar. */
  size?: 'dense'
  /** The name of the pull-down when it is not in a Field with a visible label (its `aria-label`). */
  label?: string
  disabled?: boolean
  /** For layout only. */
  className?: string
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

const isGroup = <Value extends string>(entry: SelectOption<Value> | SelectGroup<Value>): entry is SelectGroup<Value> => 'items' in entry

function Item<Value extends string>({ option }: { option: SelectOption<Value> }) {
  return (
    <BaseSelect.Item className={join(menuStyles.item, option.mono && styles.mono)} render={<li lang={option.lang} />} value={option.value}>
      {option.label}
    </BaseSelect.Item>
  )
}

export function Select<Value extends string>({ value, onValueChange, items, appearance = 'field', size, label, disabled, className }: SelectProps<Value>) {
  const field = useField()
  const off = Boolean(disabled ?? field?.disabled)
  const names = join(fieldStyles.frame, appearance === 'pill' && styles.pill, size === 'dense' && styles.dense, field ? className : undefined)
  const options = items.flatMap((entry) => isGroup(entry) ? entry.items : [entry]).map((option) => ({ value: option.value, label: option.selectedLabel ?? option.label }))
  return (
    <InField className={className}>
      <BaseSelect.Root<Value> disabled={off} items={options} onValueChange={(next) => { if (next !== null) onValueChange(next) }} value={value}>
        <div className={names} data-field="">
          <BaseSelect.Trigger aria-label={label} className={styles.trigger}>
            <BaseSelect.Value />
            <ArrowDropDownIcon aria-hidden className={styles.icon} />
          </BaseSelect.Trigger>
          <FieldOutline disabled={off} />
        </div>
        <BaseSelect.Portal>
          <BaseSelect.Positioner
            align="start"
            alignItemWithTrigger={false}
            className={menuStyles.positioner}
            // MUI's Menu kept 16 px from the window's edges.
            collisionPadding={16}
            side="bottom"
          >
            {/* data-modal-overlay tells the app's own Escape handlers that a modal popup is open and closes first. */}
            <BaseSelect.Popup className={join(menuStyles.popup, menuStyles.modal, frame(), styles.popup)} data-modal-overlay="">
              <BaseSelect.List render={<ul className={styles.list} />}>
                {items.map((entry, index) => isGroup(entry)
                  ? [<MenuGroupLabel key={`group-${index}`}>{entry.label}</MenuGroupLabel>, ...entry.items.map((option) => <Item key={option.value} option={option} />)]
                  : <Item key={entry.value} option={entry} />)}
              </BaseSelect.List>
            </BaseSelect.Popup>
          </BaseSelect.Positioner>
        </BaseSelect.Portal>
      </BaseSelect.Root>
    </InField>
  )
}
