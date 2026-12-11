import Autocomplete from '@mui/material/Autocomplete'
import TextField from '@mui/material/TextField'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { useFieldProps } from './fieldParts'

/*
 * A text input that offers items to choose from as the user types (docs/base-ui-target-api.md, Combobox).
 * Inside a Field it shows the Field's label, description and error. For now it is MUI's Autocomplete inside
 * (D4 of docs/base-ui-migration.md): this step changes the call sites, s2-inputs-internals the inside
 * (s0-confirm (e)).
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

const showAll = <Item,>(items: Item[]) => items

export function Combobox<Item>(props: ComboboxProps<Item>) {
  const { items, value, onValueChange, multiple, onInputValueChange, itemToString, isItemEqualToValue, itemKey, renderItem, serverFiltered, hideSelected, loading, loadingText, emptyText, onOpenChange, autoHighlight, disabled, clearLabel, className, placeholder, autoFocus, ...rest } = props
  const { renderChip, ...native } = rest as typeof rest & { renderChip?: MultipleProps<Item>['renderChip'] }
  const field = useFieldProps(disabled)
  return (
    <Autocomplete<Item, boolean, false, false>
      autoHighlight={autoHighlight}
      className={className}
      clearText={clearLabel}
      disabled={field.textField.disabled}
      filterOptions={serverFiltered ? showAll : undefined}
      filterSelectedOptions={hideSelected}
      getOptionKey={itemKey}
      getOptionLabel={itemToString}
      isOptionEqualToValue={isItemEqualToValue}
      loading={loading}
      loadingText={loadingText}
      multiple={multiple}
      noOptionsText={emptyText}
      onChange={(_, next) => (onValueChange as (value: Item | Item[] | null) => void)(next)}
      onClose={onOpenChange ? () => onOpenChange(false) : undefined}
      onInputChange={onInputValueChange ? (_, next, reason) => { if (reason === 'input' || reason === 'clear') onInputValueChange(next, reason) } : undefined}
      onOpen={onOpenChange ? () => onOpenChange(true) : undefined}
      options={items}
      renderInput={(params) => <TextField {...params} {...field.textField} autoFocus={autoFocus} disabled={params.disabled} placeholder={placeholder} slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, 'aria-label': field.ariaLabel, ...native } }} />}
      renderOption={renderItem ? (optionProps, item) => {
        const { key, ...itemProps } = optionProps
        return <li key={key} {...itemProps}>{renderItem(item)}</li>
      } : undefined}
      renderValue={renderChip ? (values, getItemProps) => (values as Item[]).map((item, index) => renderChip(item, getItemProps({ index }) as ComboboxChipProps & { key: number })) : undefined}
      value={value as Item | Item[] | null}
    />
  )
}
