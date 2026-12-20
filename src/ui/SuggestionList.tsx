import type { ReactNode } from 'react'

import { panelFrame } from './lines'
import { type Anchor } from './overlayPlace'
import { Popover, PopoverPopup } from './Popover'
import styles from './SuggestionList.module.css'
import optionStyles from './Option.module.css'
import { suggestionId } from './suggestionIds'

/*
 * The candidates a text field offers, listed under it while the focus stays in the field
 * (docs/base-ui-target-api.md, SuggestionList): a listbox on src/ui's Popover with `modal={false}`. The field is the
 * combobox: it points at the list with `aria-controls`, at the highlighted option with `aria-activedescendant`
 * (`suggestionId`), and moves the highlight and chooses with the keys itself.
 */

export interface Suggestion {
  key: string
  label: ReactNode
}

export interface SuggestionListProps {
  open: boolean
  /** The field the list opens under, as wide as it. */
  anchor: Anchor
  /** The list's id, for the field's `aria-controls`. */
  id: string
  /** The list's name. */
  label: string
  /** A small heading above the options, outside the list. */
  heading?: ReactNode
  options: readonly Suggestion[]
  /** The highlighted option, or -1 for none. */
  activeIndex: number
  onDismiss?: () => void
  onChoose: (index: number) => void
}

export function SuggestionList({ open, anchor, id, label, heading, options, activeIndex, onChoose, onDismiss }: SuggestionListProps) {
  return (
    <Popover modal={false} onOpenChange={next => { if (!next) onDismiss?.() }} open={open}>
      <PopoverPopup anchor={anchor} className={`${styles.panel} ${panelFrame()}`} sideOffset={4}>
        {heading ? <div className={styles.heading}>{heading}</div> : null}
        <ul aria-label={label} className={styles.list} id={id} role="listbox">
          {options.map((option, index) => (
            <li
              aria-selected={index === activeIndex}
              className={optionStyles.suggestion}
              data-highlighted={index === activeIndex ? '' : undefined}
              id={suggestionId(id, index)}
              key={option.key}
              onClick={() => onChoose(index)}
              // The focus stays in the field.
              onMouseDown={(event) => event.preventDefault()}
              role="option"
            >
              {option.label}
            </li>
          ))}
        </ul>
      </PopoverPopup>
    </Popover>
  )
}
