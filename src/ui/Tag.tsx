import Chip from '@mui/material/Chip'
import type { ComponentPropsWithRef, MouseEventHandler, ReactElement, SyntheticEvent } from 'react'
import CancelRoundedIcon from './icons/CancelRounded'
import { frame } from './lines'
import styles from './Tag.module.css'

/*
 * A small label for a state or a piece of metadata (docs/base-ui-target-api.md, Tag). For now it is MUI's Chip
 * inside (D4 of docs/base-ui-migration.md): this step changes the call sites, s2-actions-internals the inside.
 */

export type TagTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info' | 'merged'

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

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ') || undefined

export function Tag({ label, icon, tone = 'neutral', filled, mono, wrap, onRemove, removeLabel, className, ...props }: TagProps) {
  return (
    <Chip
      className={join(className, mono && styles.mono, wrap && styles.wrap, wrap && frame({ tone: 'strong' }))}
      classes={wrap ? { label: styles.wrapLabel } : undefined}
      color={tone === 'neutral' ? 'default' : tone === 'merged' ? 'secondary' : tone}
      data-tag=""
      deleteIcon={onRemove ? <CancelRoundedIcon aria-label={removeLabel} /> : undefined}
      icon={icon}
      label={label}
      onDelete={onRemove}
      size="small"
      variant={filled ? 'filled' : 'outlined'}
      {...props}
    />
  )
}
