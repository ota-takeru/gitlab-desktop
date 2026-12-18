import { Button as BaseButton } from '@base-ui/react/button'
import { useRender } from '@base-ui/react/use-render'
import type { ComponentPropsWithRef, KeyboardEvent, MouseEvent, MouseEventHandler, ReactElement, SyntheticEvent } from 'react'
import { chipLook, chipStyles, type ChipTone } from './chipLook'
import CancelRoundedIcon from './icons/CancelRounded'
import { frame } from './lines'
import styles from './Tag.module.css'

/*
 * A small label for a state or a piece of metadata (docs/base-ui-target-api.md, Tag): the app's own chip. A tag
 * with onClick is pressable through Base UI's Button. A tag with onRemove has a remove <button> after its label;
 * when it is pressable too, its label is a button of its own beside the remove button.
 */

export type TagTone = ChipTone

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'children' | 'color' | 'onClick' | 'style'>

interface TagBaseProps extends NativeProps {
  label: string | number
  /** Before the label: the shape of a state, so it never reads by colour alone. */
  icon?: ReactElement
  tone?: TagTone
  /** Filled with the tone's colour instead of outlined. */
  filled?: boolean
  /** The label in the code font, for a SHA or a search term. */
  mono?: boolean
  /** Lets a long label wrap onto more lines, for a comment's target. */
  wrap?: boolean
  /** Makes the tag pressable. */
  onClick?: MouseEventHandler<HTMLElement>
  disabled?: boolean
}

export type TagProps = TagBaseProps & ({ onRemove?: undefined; removeRender?: undefined; removeLabel?: undefined } | {
  /** Shows a remove button after the label. Backspace or Delete on a pressable tag's label removes it too. */
  onRemove?: (event: SyntheticEvent) => void
  /** The element the remove button renders as, such as Combobox's ChipRemove (ComboboxChipProps). */
  removeRender?: ReactElement
  /** The remove button's name. */
  removeLabel: string
})

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

export function Tag({ label, icon, tone = 'neutral', filled = false, mono, wrap, onClick, disabled, onRemove, removeRender, removeLabel, onKeyDown, className, ...props }: TagProps) {
  const removable = onRemove !== undefined || removeRender !== undefined
  const names = chipLook(tone, filled && !wrap, onClick !== undefined, mono && styles.mono, wrap && styles.wrap, wrap && frame({ tone: 'strong' }), className)
  const remove = useRender({
    enabled: removable,
    render: removeRender ?? <button type="button" />,
    props: {
      'aria-label': removeLabel,
      className: join(styles.remove, tone === 'neutral' && styles.neutralRemove, filled && !wrap && styles.filledRemove),
      disabled,
      onClick: onRemove ? (event: MouseEvent) => { event.stopPropagation(); onRemove(event) } : undefined,
      children: <CancelRoundedIcon aria-hidden />,
    },
  })
  const content = (
    <>
      {icon ? <span className={chipStyles.icon}>{icon}</span> : null}
      <span className={wrap ? `${chipStyles.label} ${styles.wrapLabel}` : typeof label === 'number' ? `${chipStyles.label} ${chipStyles.number}` : chipStyles.label}>{label}</span>
    </>
  )
  const press = onClick ? (event: MouseEvent<HTMLElement>) => onClick(event) : undefined
  if (onClick === undefined || removable) {
    // The tag itself is no control: a pressable one's label is a button, and the remove button sits beside it.
    const keyDown = (event: KeyboardEvent<HTMLElement>) => {
      if (onRemove && (event.key === 'Backspace' || event.key === 'Delete')) {
        event.preventDefault()
        onRemove(event)
      }
    }
    return (
      <div className={names} data-disabled={disabled ? '' : undefined} data-tag="" onKeyDown={onKeyDown} {...props}>
        {onClick === undefined ? content : <BaseButton className={styles.press} disabled={disabled} onClick={press} onKeyDown={keyDown}>{content}</BaseButton>}
        {remove}
      </div>
    )
  }
  return (
    <BaseButton
      className={names}
      data-tag=""
      disabled={disabled}
      nativeButton={false}
      onClick={press}
      onKeyDown={onKeyDown ? (event) => onKeyDown(event as unknown as KeyboardEvent<HTMLDivElement>) : undefined}
      render={<div />}
      {...(props as Omit<ComponentPropsWithRef<typeof BaseButton>, 'render'>)}
    >
      {content}
    </BaseButton>
  )
}
