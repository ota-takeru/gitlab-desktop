import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentPropsWithRef, KeyboardEvent, MouseEvent, MouseEventHandler, ReactElement, SyntheticEvent } from 'react'
import { chipLook, chipStyles, type ChipTone } from './chipLook'
import CancelRoundedIcon from './icons/CancelRounded'
import { frame } from './lines'
import styles from './Tag.module.css'

/*
 * A small label for a state or a piece of metadata (docs/base-ui-target-api.md, Tag): the app's own chip. A tag
 * with onClick or onRemove is pressable through Base UI's Button, rendered as the tag's <div>.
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
  onClick?: MouseEventHandler<HTMLDivElement>
  disabled?: boolean
}

export type TagProps = TagBaseProps & ({ onRemove?: undefined; removeLabel?: undefined } | {
  /** Shows a remove button after the label. */
  onRemove: (event: SyntheticEvent) => void
  /** The remove button's name. */
  removeLabel: string
})

export function Tag({ label, icon, tone = 'neutral', filled = false, mono, wrap, onClick, disabled, onRemove, removeLabel, onKeyDown, className, ...props }: TagProps) {
  // As MUI's Chip, a tag that can be removed is pressable too, and Backspace or Delete on it removes it.
  const pressable = onClick !== undefined || onRemove !== undefined
  const names = chipLook(tone, filled && !wrap, pressable, mono && styles.mono, wrap && styles.wrap, wrap && frame({ tone: 'strong' }), className)
  const content = (
    <>
      {icon ? <span className={chipStyles.icon}>{icon}</span> : null}
      <span className={wrap ? `${chipStyles.label} ${styles.wrapLabel}` : chipStyles.label}>{label}</span>
      {onRemove ? (
        <CancelRoundedIcon
          aria-label={removeLabel}
          className={[styles.removeIcon, tone === 'neutral' && styles.neutralRemove, filled && !wrap && styles.filledRemove].filter(Boolean).join(' ')}
          onClick={(event) => { event.stopPropagation(); onRemove(event) }}
        />
      ) : null}
    </>
  )
  if (!pressable) {
    return <div aria-disabled={disabled || undefined} className={names} data-tag="" onKeyDown={onKeyDown} {...props}>{content}</div>
  }
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event)
    if (onRemove && event.target === event.currentTarget && (event.key === 'Backspace' || event.key === 'Delete')) {
      event.preventDefault()
      onRemove(event)
    }
  }
  return (
    <BaseButton
      className={names}
      data-tag=""
      disabled={disabled}
      nativeButton={false}
      onClick={onClick ? (event) => onClick(event as unknown as MouseEvent<HTMLDivElement>) : undefined}
      onKeyDown={(event) => keyDown(event as unknown as KeyboardEvent<HTMLDivElement>)}
      render={<div />}
      {...(props as Omit<ComponentPropsWithRef<typeof BaseButton>, 'render'>)}
    >
      {content}
    </BaseButton>
  )
}
