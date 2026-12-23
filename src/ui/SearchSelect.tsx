import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import type { KeyboardEvent, ReactNode } from 'react'
import { useT } from '../i18n/useT'
import { isComposing } from '../lib/eventTargets'
import fieldStyles from './Field.module.css'
import ArrowDropDownIcon from './icons/ArrowDropDown'
import { frame } from './lines'
import menuStyles from './Menu.module.css'
import optionStyles from './Option.module.css'
import styles from './SearchSelect.module.css'
import selectStyles from './Select.module.css'

/*
 * A pull-down for more items than its list can hold, such as a repository's branches: closed it is a Select, and its
 * list has a search on top. Base UI's Combobox with its input in the popup. The caller searches and gives the items.
 */

export interface SearchSelectOption<Value extends string> {
  value: Value
  /** The item's row in the list, and what the closed pull-down shows while it is chosen. */
  label: string
  /** In the code font, such as a branch name; the closed pull-down shows it in the body font. */
  mono?: boolean
}

export interface SearchSelectProps<Value extends string> {
  /** The chosen item, which `items` need not have. */
  value: SearchSelectOption<Value>
  onValueChange: (value: Value) => void
  items: readonly SearchSelectOption<Value>[]
  /** The text in the search, empty again when the list closes. */
  onSearchChange: (search: string) => void
  /** The name of the pull-down (its `aria-label`). */
  label: string
  searchLabel: string
  searchPlaceholder?: string
  loading?: boolean
  /** Instead of the items when there are none. */
  emptyText?: ReactNode
  /** For layout only. */
  className?: string
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

export function SearchSelect<Value extends string>({ value, onValueChange, items, onSearchChange, label, searchLabel, searchPlaceholder, loading, emptyText, className }: SearchSelectProps<Value>) {
  const t = useT()
  return (
    <BaseCombobox.Root<SearchSelectOption<Value>>
      autoHighlight
      filter={null}
      isItemEqualToValue={(item, chosen) => item.value === chosen.value}
      itemToStringLabel={(item) => item.label}
      items={items as SearchSelectOption<Value>[]}
      onInputValueChange={onSearchChange}
      onValueChange={(next) => { if (next) onValueChange(next.value) }}
      value={value}
    >
      <div className={join(fieldStyles.frame, className)} data-field="">
        <BaseCombobox.Trigger aria-label={label} className={selectStyles.trigger}>
          {value.label}
          <ArrowDropDownIcon aria-hidden className={selectStyles.icon} />
        </BaseCombobox.Trigger>
      </div>
      <BaseCombobox.Portal>
        <BaseCombobox.Positioner align="start" className={menuStyles.positioner} collisionPadding={16} side="bottom">
          <BaseCombobox.Popup aria-label={label} className={join(menuStyles.popup, frame(), styles.popup)}>
            <div className={join(fieldStyles.frame, styles.search)} data-field="">
              <BaseCombobox.Input
                aria-label={searchLabel}
                className={fieldStyles.control}
                onKeyDown={(event: KeyboardEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) => {
                  // Enter while nothing is found yet would close the list without a choice.
                  if (isComposing(event) || event.key === 'Enter' && !items.length) event.preventBaseUIHandler()
                }}
                placeholder={searchPlaceholder}
              />
            </div>
            <BaseCombobox.Empty>
              <div className={styles.status}>{loading ? t('common.ui.loading') : emptyText ?? t('common.ui.noOptions')}</div>
            </BaseCombobox.Empty>
            <BaseCombobox.List className={styles.list}>
              {(item: SearchSelectOption<Value>) => <BaseCombobox.Item className={optionStyles.combobox} key={item.value} value={item}>
                <span className={join(styles.label, item.mono && styles.mono)}>{item.label}</span>
              </BaseCombobox.Item>}
            </BaseCombobox.List>
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </BaseCombobox.Root>
  )
}
