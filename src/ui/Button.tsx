import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { buttonContent, buttonLook, type ButtonKind } from './buttonLook'

/*
 * A button with a text label (docs/base-ui-target-api.md, Button and "Buttons"): Base UI's Button, with the look
 * of buttonLook.module.css.
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-pressed' | 'children' | 'color' | 'style' | 'type'>

export interface ButtonProps extends NativeProps {
  /** How much the button stands out ("Buttons" in the target API). */
  kind?: ButtonKind
  /** An action that cannot be undone; with primary, secondary or plain. */
  danger?: boolean
  /** 24 px, for a button in a caption row. */
  compact?: boolean
  /** Sets `aria-pressed` and shows the button pressed. */
  pressed?: boolean
  /** muted: the label in the muted text colour; success: a resolved state, as ResolveToggle shows it. */
  tone?: 'muted' | 'success'
  /** The icon before the label. */
  icon?: ReactNode
  /** The icon after the label. */
  endIcon?: ReactNode
  type?: 'button' | 'submit'
  children: ReactNode
}

export function Button({ kind = 'plain', danger, compact, pressed, tone, icon, endIcon, type = 'button', className, children, ...props }: ButtonProps) {
  const look = buttonLook(kind, { danger, compact, pressed, tone })
  return (
    <BaseButton aria-pressed={pressed} className={className ? `${look.className} ${className}` : look.className} data-frameless={look.frameless ? '' : undefined} type={type} {...props}>
      {buttonContent(icon, children, endIcon)}
    </BaseButton>
  )
}
