import { isComposing } from '../lib/eventTargets'
import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import { useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { useT } from '../i18n/useT'
import styles from './Combobox.module.css'
import optionStyles from './Option.module.css'
import fieldStyles from './Field.module.css'
import ArrowDropDownIcon from './icons/ArrowDropDown'
import CloseIcon from './icons/Close'
import { Chip } from './Tag'

/*
 * A text input that offers items to choose from as the user types (docs/base-ui-target-api.md, Combobox): Base UI's
 * Combobox in the app's field frame.
 */

/**
 * The props a chosen item of a multiple Combobox gives the chip that `renderChip` draws. `removeRender` is Base UI's
 * Combobox.ChipRemove, which a Tag renders its remove button as, so the button removes the item.
 */
export interface ComboboxChipProps {
  className: string
  disabled: boolean
  'data-item-index': number
  tabIndex: -1
  removeRender: ReactElement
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
const inputReasons: Partial<Record<string, 'input' | 'clear'>> = { 'input-change': 'input', 'input-clear': 'clear', 'clear-press': 'clear', 'escape-key': 'clear' }

export function Combobox<Item>(props: ComboboxProps<Item>) {
  const { items, value, onValueChange, multiple, onInputValueChange, itemToString, isItemEqualToValue, itemKey, renderItem, serverFiltered, hideSelected, loading, loadingText, emptyText, onOpenChange, autoHighlight, disabled, clearLabel, className, placeholder, autoFocus, onKeyDown, ...rest } = props
  const { renderChip, ...native } = rest as typeof rest & { renderChip?: MultipleProps<Item>['renderChip'] }
  const t = useT()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const chosen = multiple ? (value as Item[]) : []
  const same = isItemEqualToValue ?? Object.is
  const shown = multiple && hideSelected ? items.filter((item) => !chosen.some((picked) => same(item, picked))) : items
  const label = (item: Item) => (itemToString ? itemToString(item) : String(item))
  const change = (next: Item | Item[] | null) => (onValueChange as (next: Item | Item[] | null) => void)(next)
  const clearable = !disabled && ((multiple ? chosen.length > 0 : value !== null) || text !== '')

  const input = (
    <BaseCombobox.Input
      {...native}
      autoFocus={autoFocus}
      className={join(fieldStyles.control, styles.input)}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) => {
        if (isComposing(event)) { event.preventBaseUIHandler(); return }
        onKeyDown?.(event)
      }}
      placeholder={placeholder}
    />
  )
  const chip = (item: Item, index: number, base: object): ReactElement => {
    const chipProps = { ...base, className: styles.chip, disabled: Boolean(disabled), 'data-item-index': index, tabIndex: -1, removeRender: <BaseCombobox.ChipRemove />, key: index } as ComboboxChipProps & { key: number }
    if (renderChip) return <>{renderChip(item, chipProps)}</>
    const { key, ...tagProps } = chipProps
    return <Chip key={key} {...tagProps} variant="solid" removeLabel={t('common.ui.removeItem', { name: label(item) })}>{label(item)}</Chip>
  }

  return (
    <BaseCombobox.Root<Item, boolean | undefined>
      autoHighlight={autoHighlight}
      disabled={disabled}
      filter={serverFiltered ? null : undefined}
      isItemEqualToValue={isItemEqualToValue}
      itemToStringLabel={itemToString}
      items={shown as Item[]}
      multiple={multiple}
      onInputValueChange={(next, details) => {
        setText(next)
        const reason = inputReasons[details.reason]
        if (reason) onInputValueChange?.(next, reason)
      }}
      onOpenChange={next => { setOpen(next); onOpenChange?.(next) }}
      onValueChange={next => change(next as Item | Item[] | null)}
      value={value as Item | Item[] | null}
    >
      <BaseCombobox.InputGroup className={join(fieldStyles.frame, styles.frame, clearable && styles.clearable, className)} data-field="">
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
      </BaseCombobox.InputGroup>
      <BaseCombobox.Portal>
        <BaseCombobox.Positioner align="start" className={styles.positioner} side="bottom">
          <BaseCombobox.Popup className={styles.popup}>
            <BaseCombobox.Empty>
              <div className={styles.status}>{loading ? loadingText ?? t('common.ui.loading') : emptyText ?? t('common.ui.noOptions')}</div>
            </BaseCombobox.Empty>
            <BaseCombobox.List className={styles.list}>
              {(item: Item) => <BaseCombobox.Item className={optionStyles.combobox} key={itemKey ? itemKey(item) : label(item)} value={item}>{renderItem ? renderItem(item) : label(item)}</BaseCombobox.Item>}
            </BaseCombobox.List>
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </BaseCombobox.Root>
  )
}
