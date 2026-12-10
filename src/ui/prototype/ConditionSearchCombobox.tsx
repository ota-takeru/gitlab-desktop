import { Combobox } from '@base-ui/react/combobox'
import { Tooltip } from '@base-ui/react/tooltip'
import { useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, RefObject } from 'react'

import styles from './ConditionSearchCombobox.module.css'

/*
 * Prototype for the Base UI migration, step s0-combobox: the list search field of
 * src/components/ConditionSearchField.tsx rebuilt on Base UI's Combobox (multiple, with chips).
 * The props are the same as ConditionSearchField's, so the two can be compared side by side in the UI catalog.
 * Not used by the app's screens.
 *
 * The applied conditions are the combobox's value (its chips) and the conditions that can be added are its items.
 * Choosing an item does not add it to the value: it hands the kind back with onChoose, and the caller applies
 * the condition and passes a new tag later, as it does with ConditionSearchField.
 */

/** An applied condition, shown as a tag in the field: the tag opens its editor, ✕ removes it. */
export interface ConditionTag {
  key: string
  label: string
  code?: boolean
  onOpen?: (event: MouseEvent<HTMLElement>) => void
  /** Without it the tag is fixed, such as the list's own project, and neutral in colour. */
  onRemove?: () => void
  removeLabel?: string
}

interface ConditionMenu<Kind extends string> {
  id: string
  label: string
  title: string
  options: readonly { kind: Kind; label: string }[]
  onChoose: (kind: Kind, anchor: HTMLElement) => void
}

interface ConditionSearchComboboxProps<Kind extends string> {
  appliedLabel?: string
  inputRef: RefObject<HTMLInputElement | null>
  label: string
  menu?: ConditionMenu<Kind>
  onChange: (value: string) => void
  placeholder: string
  readOnly?: boolean
  submitLabel: string
  submitTooltip: string
  tags?: readonly ConditionTag[]
  value: string
}

/** A tag or an addable condition; the two share one item type because Base UI's value and items have the same type. */
interface Entry<Kind extends string> {
  id: string
  label: string
  kind?: Kind
  tag?: ConditionTag
}

const sameEntry = <Kind extends string>(a: Entry<Kind>, b: Entry<Kind>) => a.id === b.id
const entryLabel = <Kind extends string>(entry: Entry<Kind>) => entry.label

function SearchIcon() {
  return <svg aria-hidden className={styles.searchIcon} viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27c1.2-1.4 1.82-3.31 1.48-5.34-.47-2.78-2.79-5-5.59-5.34-4.23-.52-7.79 3.04-7.27 7.27.34 2.8 2.56 5.12 5.34 5.59 2.03.34 3.94-.28 5.34-1.48l.27.28v.79l4.25 4.25c.41.41 1.08.41 1.49 0s.41-1.08 0-1.49zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14" /></svg>
}

function RemoveIcon() {
  return <svg aria-hidden viewBox="0 0 24 24"><path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2m4.3 14.3c-.39.39-1.02.39-1.41 0L12 13.41 9.11 16.3c-.39.39-1.02.39-1.41 0a.996.996 0 0 1 0-1.41L10.59 12 7.7 9.11a.996.996 0 0 1 0-1.41c.39-.39 1.02-.39 1.41 0L12 10.59l2.89-2.89c.39-.39 1.02-.39 1.41 0s.39 1.02 0 1.41L13.41 12l2.89 2.89c.38.38.38 1.02 0 1.41" /></svg>
}

function SubmitButton({ label, tooltip }: { label: string; tooltip: string }) {
  return <Tooltip.Root>
    <Tooltip.Trigger aria-label={label} className={styles.submit} type="submit">
      <svg aria-hidden viewBox="0 0 24 24"><path d="M19 8v3H5.83l2.88-2.88c.39-.39.39-1.02 0-1.41a.996.996 0 0 0-1.41 0L2.71 11.3c-.39.39-.39 1.02 0 1.41L7.3 17.3c.39.39 1.02.39 1.41 0s.39-1.02 0-1.41L5.83 13H20c.55 0 1-.45 1-1V8c0-.55-.45-1-1-1s-1 .45-1 1" /></svg>
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Positioner className={styles.layer} sideOffset={4}>
        <Tooltip.Popup className={styles.tooltip}>{tooltip}</Tooltip.Popup>
      </Tooltip.Positioner>
    </Tooltip.Portal>
  </Tooltip.Root>
}

/** The tag's own content: the label opens its editor when it can, and ✕ removes it. */
function TagContent({ removeButton, tag }: { removeButton: React.ReactNode; tag: ConditionTag }) {
  return <>
    {tag.onOpen ? <button className={styles.tagLabel} onClick={tag.onOpen} type="button">{tag.label}</button> : <span className={styles.tagLabel}>{tag.label}</span>}
    {tag.onRemove ? removeButton : null}
  </>
}

const tagClass = (tag: ConditionTag) => [styles.tag, tag.onRemove ? styles.tagRemovable : styles.tagFixed, tag.code ? styles.tagCode : ''].filter(Boolean).join(' ')

/** The search field of a list, on Base UI: a word, applied conditions as chips inside it, and a list of conditions to add. Goes inside the list's form. */
export function ConditionSearchCombobox<Kind extends string>({ appliedLabel, inputRef, label, menu, onChange, placeholder, readOnly, submitLabel, submitTooltip, tags = [], value }: ConditionSearchComboboxProps<Kind>) {
  const fieldRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  if (!menu) {
    // Without a menu the field is a plain search box, as ConditionSearchField is.
    return <div className={styles.field}>
      <SearchIcon />
      {tags.length ? <div aria-label={appliedLabel} className={styles.chips} role="group">
        {tags.map((tag) => <span className={tagClass(tag)} key={tag.key}>
          <TagContent removeButton={<button aria-label={tag.removeLabel} className={styles.tagRemove} onClick={tag.onRemove} type="button"><RemoveIcon /></button>} tag={tag} />
        </span>)}
      </div> : null}
      <input aria-label={label} className={styles.input} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} readOnly={readOnly} ref={inputRef} value={value} />
      <SubmitButton label={submitLabel} tooltip={submitTooltip} />
    </div>
  }

  const items: Entry<Kind>[] = menu.options.map(({ kind, label: optionLabel }) => ({ id: `option:${kind}`, kind, label: optionLabel }))
  const selected: Entry<Kind>[] = tags.map((tag) => ({ id: `tag:${tag.key}`, label: tag.label, tag }))

  return <Combobox.Root<Entry<Kind>, true>
    // The word searches the list; it does not filter the conditions.
    filter={null}
    inputValue={value}
    isItemEqualToValue={sameEntry}
    itemToStringLabel={entryLabel}
    items={items}
    multiple
    onInputValueChange={(next, details) => {
      // Only typing changes the word: Base UI also clears it when an item is chosen or on Escape.
      if (details.reason !== 'input-change') return
      // Typing closes the conditions, as in ConditionSearchField.
      setOpen(false)
      onChange(next)
    }}
    onOpenChange={(next, details) => {
      if (!next) setOpen(false)
      // Typing opens a Base UI combobox; here the conditions open only on a click or the arrow keys.
      else if (details.reason !== 'input-change' && menu.options.length) setOpen(true)
    }}
    onValueChange={(next, details) => {
      if (details.reason === 'escape-key') return
      const chosen = next.find((entry) => entry.kind !== undefined)
      if (chosen?.kind !== undefined) {
        setOpen(false)
        if (fieldRef.current) menu.onChoose(chosen.kind, fieldRef.current)
        return
      }
      // A chip removed with its ✕, Backspace in the empty field, or Backspace/Delete on the chip. Fixed tags stay.
      const kept = new Set(next.map((entry) => entry.id))
      for (const entry of selected) if (!kept.has(entry.id)) entry.tag?.onRemove?.()
    }}
    open={open}
    readOnly={readOnly}
    value={selected}
  >
    <Combobox.InputGroup className={styles.field} ref={fieldRef}>
      <SearchIcon />
      <Combobox.Chips aria-label={tags.length ? appliedLabel : undefined} className={styles.chipsWithInput}>
        {selected.map((entry) => {
          const tag = entry.tag as ConditionTag
          // A mousedown on a chip would otherwise open the conditions (the chips' container opens them on a press).
          return <Combobox.Chip className={tagClass(tag)} key={entry.id} onMouseDown={(event) => event.stopPropagation()}>
            <TagContent removeButton={<Combobox.ChipRemove aria-label={tag.removeLabel} className={styles.tagRemove}><RemoveIcon /></Combobox.ChipRemove>} tag={tag} />
          </Combobox.Chip>
        })}
        <Combobox.Input
          aria-label={label}
          className={styles.input}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement> & { preventBaseUIHandler: () => void }) => {
            // Base UI clears the word and every chip on Escape while closed; ConditionSearchField leaves both.
            if (event.key === 'Escape' && !open) event.preventBaseUIHandler()
          }}
          placeholder={placeholder}
          ref={inputRef}
        />
      </Combobox.Chips>
      <SubmitButton label={submitLabel} tooltip={submitTooltip} />
    </Combobox.InputGroup>
    <Combobox.Portal>
      <Combobox.Positioner align="start" className={styles.layer} collisionPadding={8} side="bottom" sideOffset={4}>
        <Combobox.Popup className={styles.popup}>
          <div className={styles.popupTitle}>{menu.title}</div>
          <Combobox.List aria-label={menu.label} className={styles.list} id={menu.id}>
            {(item: Entry<Kind>) => <Combobox.Item className={styles.option} key={item.id} value={item}>{item.label}</Combobox.Item>}
          </Combobox.List>
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  </Combobox.Root>
}
