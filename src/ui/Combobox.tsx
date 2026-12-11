import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import { useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { useT } from '../i18n/useT'
import styles from './Combobox.module.css'
import fieldStyles from './Field.module.css'
import { useFieldState } from './fieldParts'
import { FieldOutline, FieldShell } from './FieldShell'
import ArrowDropDownIcon from './icons/ArrowDropDown'
import CloseIcon from './icons/Close'
import { Tag } from './Tag'

/*
 * A text input that offers items to choose from as the user types (docs/base-ui-target-api.md, Combobox): Base UI's
 * Combobox in the app's field frame (src/ui/FieldShell.tsx), drawn and behaving as MUI's Autocomplete did. Inside a
 * Field it shows the Field's label, description and error. Base UI's Combobox was chosen over React Aria's
 * useComboBox (s0-confirm (e)); the reasons are in the done of s2-inputs-internals.
 */

/** The props a chosen item of a multiple Combobox gives the chip that `renderChip` draws. */
export interface ComboboxChipProps {
  className: string
  disabled: boolean
  'data-item-index': number
  tabIndex: -1
  onDelete: (event: unknown) => void
}

type NativeProps = Omit<ComponentPropsWithRef<'input'>, 'children' | 'color' | 'defaultValue' | 'disabled' | 'onChange' | 'size' | 'style' | 'type' | 'value'>

interface CommonProps<Item> extends NativeProps {
  items: readonly Item[]
  /** The text the user typed. Called only when the user types or clears the text, not when an item is chosen. */
  onInputValueChange?: (value: string, reason: 'input' | 'clear') => void
  itemToString?: (item: Item) => string
  isItemEqualToValue?: (item: Item, value: Item) => boolean
  itemKey?: (item: Item) => string
  /** The content of an item's row in the list; by default `itemToString`. */
  renderItem?: (item: Item) => ReactNode
  /** The items are already filtered, for example by the server, so the Combobox shows them all. */
  serverFiltered?: boolean
  /** The chosen items are not offered again. */
  hideSelected?: boolean
  loading?: boolean
  loadingText?: ReactNode
  emptyText?: ReactNode
  onOpenChange?: (open: boolean) => void
  /** The first item is highlighted as the list opens, so Enter chooses it. */
  autoHighlight?: boolean
  disabled?: boolean
  clearLabel?: string
}

interface SingleProps<Item> extends CommonProps<Item> {
  multiple?: false
  value: Item | null
  onValueChange: (value: Item | null) => void
}

interface MultipleProps<Item> extends CommonProps<Item> {
  multiple: true
  value: Item[]
  onValueChange: (value: Item[]) => void
  /** Draws a chosen item in the field; by default a chip with its text. */
  renderChip?: (item: Item, chipProps: ComboboxChipProps & { key: number }) => ReactNode
}

export type ComboboxProps<Item> = SingleProps<Item> | MultipleProps<Item>

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

/** The reasons of Base UI's input changes that the caller hears of, by the names of MUI's Autocomplete. */
const inputReasons: Partial<Record<string, 'input' | 'clear'>> = { 'input-change': 'input', 'input-clear': 'clear', 'clear-press': 'clear' }

export function Combobox<Item>(props: ComboboxProps<Item>) {
  const { items, value, onValueChange, multiple, onInputValueChange, itemToString, isItemEqualToValue, itemKey, renderItem, serverFiltered, hideSelected, loading, loadingText, emptyText, onOpenChange, autoHighlight, disabled, clearLabel, className, placeholder, autoFocus, onKeyDown, ...rest } = props
  const { renderChip, ...native } = rest as typeof rest & { renderChip?: MultipleProps<Item>['renderChip'] }
  const t = useT()
  const field = useFieldState(disabled)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  // The value as last handed to the caller, so that a chip removed twice in one press is removed once.
  const latest = useRef(value)
  useLayoutEffect(() => { latest.current = value }, [value])
  const chosen = multiple ? (value as Item[]) : []
  const same = isItemEqualToValue ?? Object.is
  const shown = multiple && hideSelected ? items.filter((item) => !chosen.some((picked) => same(item, picked))) : items
  const label = (item: Item) => (itemToString ? itemToString(item) : String(item))
  const change = (next: Item | Item[] | null) => {
    latest.current = next as typeof value
    ;(onValueChange as (next: Item | Item[] | null) => void)(next)
  }
  const openList = (next: boolean) => {
    setOpen(next)
    onOpenChange?.(next)
  }
  const remove = (item: Item) => {
    const current = latest.current as Item[]
    if (current.includes(item)) change(current.filter((picked) => picked !== item))
  }
  const filled = multiple ? chosen.length > 0 : value !== null
  // As MUI's Autocomplete, the clear button is offered once there is something to clear.
  const clearable = !field.disabled && (filled || text !== '')

  const input = (
    <BaseCombobox.Input
      aria-label={field.ariaLabel}
      {...native}
      // A name given to the input wins over the Field's label, as it did on MUI's input; Base UI would point at the label.
      {...(native['aria-label'] ? { 'aria-labelledby': undefined } : null)}
      autoFocus={autoFocus}
      className={join(fieldStyles.control, styles.input)}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) => {
        onKeyDown?.(event)
        // Base UI clears the text and the value on Escape while the list is closed; MUI's Autocomplete left both and
        // let Escape reach the dialog around it.
        if (event.key === 'Escape' && !open) event.preventBaseUIHandler()
      }}
      placeholder={placeholder}
    />
  )
  const chip = (item: Item, index: number, base: object): ReactElement => {
    const chipProps = { ...base, className: styles.chip, disabled: field.disabled, 'data-item-index': index, tabIndex: -1, onDelete: () => remove(item), key: index } as ComboboxChipProps & { key: number }
    if (renderChip) return <>{renderChip(item, chipProps)}</>
    const { key, onDelete, ...tagProps } = chipProps
    return <Tag key={key} {...tagProps} filled label={label(item)} onRemove={onDelete} removeLabel="" />
  }

  return (
    <FieldShell block className={className} field={field} shrink={filled || text !== ''}>
      <BaseCombobox.Root<Item, boolean | undefined>
        autoHighlight={autoHighlight}
        disabled={field.disabled}
        filter={serverFiltered ? null : undefined}
        isItemEqualToValue={isItemEqualToValue}
        itemToStringLabel={itemToString}
        items={shown as Item[]}
        multiple={multiple}
        onInputValueChange={(next, details) => {
          setText(next)
          const reason = inputReasons[details.reason]
          if (reason) onInputValueChange?.(next, reason)
          if (details.reason !== 'input-change') return
          // As MUI's Autocomplete, typing opens the list, and emptying the text of a single one clears its value.
          if (!open) openList(true)
          if (next === '' && !multiple && value !== null) change(null)
        }}
        onOpenChange={openList}
        onValueChange={(next, details) => {
          change(next as Item | Item[] | null)
          // MUI's Autocomplete closed its list when an item was chosen, in a multiple one too.
          if (multiple && details.reason === 'item-press') openList(false)
        }}
        open={open}
        value={value as Item | Item[] | null}
      >
        <BaseCombobox.InputGroup className={join(fieldStyles.frame, styles.frame, clearable && styles.clearable)} data-field="">
          {multiple
            ? <BaseCombobox.Chips className={styles.chips}>
                {chosen.map((item, index) => <BaseCombobox.Chip key={itemKey ? itemKey(item) : label(item)} render={(base) => chip(item, index, base)} />)}
                {input}
              </BaseCombobox.Chips>
            : input}
          <div className={styles.end}>
            {clearable ? <BaseCombobox.Clear aria-label={clearLabel ?? t('common.ui.clear')} className={`${styles.button} ${styles.clear}`} tabIndex={-1}><CloseIcon /></BaseCombobox.Clear> : null}
            <BaseCombobox.Trigger aria-label={open ? t('common.ui.closeOptions') : t('common.ui.openOptions')} className={`${styles.button} ${styles.toggle}`} tabIndex={-1}><ArrowDropDownIcon /></BaseCombobox.Trigger>
          </div>
          <FieldOutline field={field} />
        </BaseCombobox.InputGroup>
        <BaseCombobox.Portal>
          <BaseCombobox.Positioner align="start" className={styles.positioner} side="bottom">
            <BaseCombobox.Popup className={styles.popup}>
              <BaseCombobox.Empty>
                <div className={styles.status}>{loading ? loadingText ?? t('common.ui.loading') : emptyText ?? t('common.ui.noOptions')}</div>
              </BaseCombobox.Empty>
              <BaseCombobox.List className={styles.list}>
                {(item: Item) => <BaseCombobox.Item className={styles.item} key={itemKey ? itemKey(item) : label(item)} value={item}>{renderItem ? renderItem(item) : label(item)}</BaseCombobox.Item>}
              </BaseCombobox.List>
            </BaseCombobox.Popup>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      </BaseCombobox.Root>
    </FieldShell>
  )
}
