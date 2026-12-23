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
  /** Fills the button while it is pressed, where its icon alone does not tell. */
  fillPressed?: boolean
  /**
   * sm is 24 px, for a caption row or a tab; an icon that inherits the font size is 16 px. caption is a window's
   * button: as wide as the system's, as high as its container, with square corners, to meet the window's edges.
   */
  size?: 'sm' | 'md' | 'caption'
  type?: 'button' | 'submit'
  /** Keeps the focus on a button that its own click can disable. */
  focusableWhenDisabled?: boolean
}

export function IconButton({ label, tooltip, tone, pressed, fillPressed, size, type = 'button', className, children, ...props }: IconButtonProps) {
  const names = [styles.root, rowStyles.edgeControl, size === 'sm' && styles.sm, size === 'caption' && styles.caption, fillPressed && styles.fillPressed, className]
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
