import rowStyles from './Row.module.css'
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
  /** sm is 24 px, for a caption row or a tab; an icon that inherits the font size is 16 px. */
  size?: 'sm' | 'md'
  type?: 'button' | 'submit'
}

export function IconButton({ label, tooltip, tone, pressed, size, type = 'button', className, children, ...props }: IconButtonProps) {
  const names = [styles.root, rowStyles.edgeControl, size === 'sm' && styles.sm, className]
  const button = (
    <BaseButton
      aria-label={label}
      aria-pressed={pressed}
      data-tone={tone}
      className={names.filter(Boolean).join(' ')}
      type={type}
      {...props}
    >
      {children}
    </BaseButton>
  )
  return tooltip === undefined ? button : <Tooltip content={tooltip === true ? label : tooltip}>{button}</Tooltip>
}

/** An icon button raised over the content beneath it. */
export function FloatingIconButton({ className, ...props }: Omit<IconButtonProps, 'size'>) {
  return <IconButton className={[styles.floating, className].filter(Boolean).join(' ')} {...props} />
}
