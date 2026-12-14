import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import styles from './IconButton.module.css'
import { Tooltip } from './Tooltip'

/*
 * A button that shows only an icon (docs/base-ui-target-api.md, IconButton): Base UI's Button, with src/ui's Tooltip.
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'aria-pressed' | 'children' | 'color' | 'style' | 'type'>

export interface IconButtonProps extends NativeProps {
  /** The button's name, its `aria-label`. */
  label: string
  /** The icon. */
  children: ReactNode
  /** A tooltip; `true` shows the label. */
  tooltip?: ReactNode | true
  /** danger: the hover fills with the error colour, as for a window's close button. */
  tone?: 'primary' | 'danger'
  /** Sets `aria-pressed`, for a button that toggles. */
  pressed?: boolean
  /** Pulls the button 3 px toward that end of a field's adornment. */
  edge?: 'start' | 'end'
  /** 24 px, for a caption row or a tab; an icon that inherits the font size is 16 px. */
  compact?: boolean
  /** Raised over the content beneath it, with a frame and a shadow; not with compact. */
  floating?: boolean
  type?: 'button' | 'submit'
  /** Makes the button open the file picker: the props of its hidden file input. The button is then a label and takes no type. */
  fileInput?: Omit<ComponentPropsWithRef<'input'>, 'hidden' | 'type'>
}

export function IconButton({ label, tooltip, tone, pressed, edge, compact, floating, fileInput, type = 'button', className, children, ...props }: IconButtonProps) {
  const names = [styles.root, tone === 'primary' && styles.primary, tone === 'danger' && styles.danger, compact && styles.compact, !compact && floating && styles.floating, edge === 'start' && styles.edgeStart, edge === 'end' && styles.edgeEnd, className]
  const button = (
    <BaseButton
      aria-label={label}
      aria-pressed={pressed}
      className={names.filter(Boolean).join(' ')}
      data-frameless=""
      {...(fileInput ? { nativeButton: false, render: <label /> } : { type })}
      {...props}
    >
      {children}
      {fileInput ? <input hidden type="file" {...fileInput} /> : null}
    </BaseButton>
  )
  return tooltip === undefined ? button : <Tooltip content={tooltip === true ? label : tooltip}>{button}</Tooltip>
}
