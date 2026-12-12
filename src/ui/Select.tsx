import { Select as BaseSelect } from '@base-ui/react/select'
import { Children, isValidElement, type ComponentPropsWithRef, type ReactElement, type ReactNode } from 'react'
import { InField } from './Field'
import fieldStyles from './Field.module.css'
import { useField } from './fieldParts'
import { FieldOutline } from './FieldOutline'
import ArrowDropDownIcon from './icons/ArrowDropDown'
import { frame } from './lines'
import menuStyles from './Menu.module.css'
import styles from './Select.module.css'

/*
 * A pull-down that chooses one of its items (docs/base-ui-target-api.md, Select and SelectItem): Base UI's Select,
 * its trigger in the app's field frame and its list drawn as the app's menus are (Menu.module.css), as MUI's Select
 * opened a Menu. Inside a Field (src/ui/Field.tsx) its FieldLabel names it, and its className goes on the frame;
 * outside one, `label` names it, and its className goes on the Field of its own.
 */

export interface SelectProps<Value extends string> {
  value: Value
  onValueChange: (value: Value) => void
  /** What the closed pull-down shows for a value; by default the children of the chosen item. */
  renderValue?: (value: Value) => ReactNode
  /** field (default): framed like an Input. pill: on the pane's own surface, beside switches and chips. */
  appearance?: 'field' | 'pill'
  /** 28 px, for a toolbar. */
  size?: 'dense'
  /** The name of the pull-down when it is not in a Field with a visible label (its `aria-label`). */
  label?: string
  disabled?: boolean
  /** For layout only. */
  className?: string
  children: ReactNode
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

/** The children of the SelectItem with this value, among the children of a Select. */
function itemLabel(children: ReactNode, value: string): ReactNode {
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) continue
    const props = child.props as { value?: unknown; children?: ReactNode }
    if (child.type === SelectItem && props.value === value) return props.children
  }
  return null
}

export function Select<Value extends string>({ value, onValueChange, renderValue, appearance = 'field', size, label, disabled, className, children }: SelectProps<Value>) {
  const field = useField()
  const off = Boolean(disabled ?? field?.disabled)
  const names = join(fieldStyles.frame, appearance === 'pill' && styles.pill, size === 'dense' && styles.dense, field ? className : undefined)
  return (
    <InField className={className}>
      <BaseSelect.Root<Value> disabled={off} onValueChange={(next) => { if (next !== null) onValueChange(next) }} value={value}>
        <div className={names} data-field="">
          <BaseSelect.Trigger aria-label={label} className={styles.trigger}>
            <BaseSelect.Value>{(current: Value) => renderValue ? renderValue(current) : itemLabel(children, current)}</BaseSelect.Value>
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
              <BaseSelect.List render={<ul className={styles.list} />}>{children}</BaseSelect.List>
            </BaseSelect.Popup>
          </BaseSelect.Positioner>
        </BaseSelect.Portal>
      </BaseSelect.Root>
    </InField>
  )
}

type NativeItemProps = Omit<ComponentPropsWithRef<'li'>, 'children' | 'color' | 'style' | 'value'>

export interface SelectItemProps extends NativeItemProps {
  value: string
  /** In the code font, such as a branch name. */
  mono?: boolean
  children: ReactNode
}

export function SelectItem({ value, mono, className, children, ...props }: SelectItemProps): ReactElement {
  return (
    <BaseSelect.Item className={join(menuStyles.item, mono && styles.mono, className)} render={<li {...props} />} value={value}>
      {children}
    </BaseSelect.Item>
  )
}
