import { useRovingRow } from '../app/commands/rows'
import { useRef, type ReactNode } from 'react'
import { Surface } from '../ui/Surface'
import { Pressable } from '../ui/Pressable'
import styles from './ListRow.module.css'
import { Media, Row } from '../ui/Row'

interface ListRowProps {
  selected?: boolean
  disabled?: boolean
  onOpen: () => void
  /** Main content of the row. It becomes the accessible name of the open button. */
  children: ReactNode
  /** Secondary actions. They appear on hover or focus and never open the row. */
  actions?: ReactNode
  /** An action that stays visible, to the right of the others, because it also shows a state (such as a pinned row's pin). */
  stickyActions?: ReactNode
  /** Space on the row shows a preview instead of opening it. */
  onPreview?: () => void
  onFocus?: () => void
  /** The row whose preview is shown beside the list. */
  previewing?: boolean
  /** Leading visual such as a state marker. */
  leading?: ReactNode
  /** The text look of the content's first line, which the leading visual is centred on. `itemTitle` is a title at its full size (15 px). */
  leadingLine?: 'itemTitle' | 'meta'
  ariaLabel?: string
  /** The MR the row opens, as `<projectId>-<iid>`, so the list can find the row again on return. */
  mrId?: string
  /**
   * Keeps room for one action button on the right of the content, so revealed actions never cover its text.
   * On by default when the row has actions; turn it off when the content reserves its own room.
   */
  reserveActionsSpace?: boolean
}

/**
 * One row of a list pane. The whole row opens the item; trailing actions sit
 * outside the open button so they never trigger navigation.
 */

export function ListRow({ selected = false, disabled = false, onOpen, children, actions, stickyActions, onPreview, onFocus, previewing = false, leading, leadingLine = 'meta', ariaLabel, mrId, reserveActionsSpace = true }: ListRowProps) {
  const itemRef = useRef<HTMLLIElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useRovingRow(itemRef, buttonRef, onOpen, disabled, selected, mrId)
  const reserve = reserveActionsSpace && Boolean(actions || stickyActions)
  return (
    <li ref={itemRef} className={[styles.row, selected ? styles.selectedRow : '', previewing ? styles.previewingRow : ''].join(' ')}>
      <Surface ref={buttonRef} renderAs={Pressable} divider="bottom" positioned
        aria-current={selected ? 'true' : undefined}
        aria-label={ariaLabel}
        data-list-row="true"
        data-mr-id={mrId}
        data-mr-open="true"
        data-selected={selected ? 'true' : undefined}
        disabled={disabled}
        onClick={onOpen}
        onFocus={onFocus}
        // A button opens on the release of Space, so both halves of the key press are taken.
        onKeyDown={onPreview ? (event) => { if (event.key === ' ') { event.preventDefault(); onPreview() } } : undefined}
        onKeyUp={onPreview ? (event) => { if (event.key === ' ') event.preventDefault() } : undefined}
        className={[styles.open, selected ? styles.selected : previewing ? styles.previewing : ''].join(' ')}
      >
        {leading ? <Media line={leadingLine}>{leading}</Media> : null}
        <div className={reserve ? `${styles.content} ${styles.reserve}` : styles.content}>{children}</div>
      </Surface>
      {actions || stickyActions ? (
        <Row className={styles.actions}>
          {/* Hidden by width rather than display, so keyboard focus can still reach them. */}
          {actions ? <Row className={styles.hoverActions}>{actions}</Row> : null}
          {stickyActions}
        </Row>
      ) : null}
    </li>
  )
}
