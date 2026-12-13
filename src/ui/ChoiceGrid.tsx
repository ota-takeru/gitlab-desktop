import { Autocomplete } from '@base-ui/react/autocomplete'
import type { ComponentPropsWithRef, KeyboardEvent, ReactNode } from 'react'
import { InField } from './Field'
import fieldStyles from './Field.module.css'
import { FieldOutline } from './FieldOutline'

/*
 * A search box over a grid of choices, such as the emoji picker's (docs/base-ui-target-api.md, ChoiceGrid): Base UI's
 * Autocomplete, shown in place and laid out in rows. The focus stays in the box. ↓ highlights the first choice, the
 * arrow keys move the highlight through the rows and stop at the edges, and ← and → edit the text until a choice is
 * highlighted; typing removes the highlight. Enter, or a click, picks the highlighted choice through its onClick.
 * Hovering a choice highlights it too. The caller filters the choices and draws the grid; the parts draw nothing of
 * their own.
 */

/** Why the highlight moved: by the arrow keys, by the pointer, or because the choices changed. */
export type ChoiceGridHighlightReason = 'keyboard' | 'pointer' | 'none'

export interface ChoiceGridProps<Item> {
  /** The text in the box. */
  value: string
  onValueChange: (value: string) => void
  /** The highlighted choice's `value`, or undefined when none is. */
  onHighlight?: (item: Item | undefined, reason: ChoiceGridHighlightReason) => void
  children: ReactNode
}

export function ChoiceGrid<Item>({ children, onHighlight, onValueChange, value }: ChoiceGridProps<Item>) {
  return <Autocomplete.Root<Item>
    grid
    inline
    // The highlight stops at the edges, as the grid's rows do not lead back to the box.
    loopFocus={false}
    mode="none"
    onItemHighlighted={onHighlight ? (item, details) => onHighlight(item, details.reason) : undefined}
    // A pick does not write the choice into the box.
    onValueChange={(next, details) => { if (details.reason !== 'item-press') onValueChange(next) }}
    open
    value={value}
  >{children}</Autocomplete.Root>
}

export interface ChoiceGridInputProps {
  /** The box's name, its `aria-label`. */
  label: string
  placeholder?: string
  autoFocus?: boolean
  /** Shown before the text, such as a search icon. */
  leading?: ReactNode
  /** Runs before the grid's own keys; `preventBaseUIHandler` keeps the grid from handling the key. */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) => void
}

/** The search box, drawn as `Input` with `leading` and `fill`. */
export function ChoiceGridInput({ autoFocus, label, leading, onKeyDown, placeholder }: ChoiceGridInputProps) {
  return (
    <InField>
      {/* A press on the frame around the text puts the focus in the text, as Input does. */}
      <div className={`${fieldStyles.frame} ${fieldStyles.leading}`} data-field="" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.querySelector('input')?.focus() }}>
        {leading === undefined ? null : <div className={`${fieldStyles.adornment} ${fieldStyles.start}`}>{leading}</div>}
        <Autocomplete.Input aria-label={label} autoFocus={autoFocus} className={fieldStyles.control} onKeyDown={onKeyDown} placeholder={placeholder} />
        <FieldOutline fill pinned />
      </div>
    </InField>
  )
}

/** The grid of rows (role `grid`). */
export function ChoiceGridList({ label, ...props }: Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'role'> & { label: string }) {
  return <Autocomplete.List aria-label={label} {...props} />
}

/** One row of the grid; the grid counts its columns from the rows. */
export function ChoiceGridRow(props: Omit<ComponentPropsWithRef<'div'>, 'role'>) {
  return <Autocomplete.Row {...props} />
}

export interface ChoiceGridItemProps<Item> extends Omit<ComponentPropsWithRef<'div'>, 'onClick' | 'role'> {
  /** What `onHighlight` hears of while this choice is highlighted. */
  value: Item
  /** Its place among all the choices; given, the grid does not work it out from the page. */
  index: number
  /** Picks the choice: on a click, or Enter while it is highlighted. */
  onClick: () => void
}

/** A choice (role `gridcell`); Base UI marks the highlighted one with `data-highlighted`. */
export function ChoiceGridItem<Item>(props: ChoiceGridItemProps<Item>) {
  return <Autocomplete.Item {...props} />
}
