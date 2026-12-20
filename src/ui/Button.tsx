import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { buttonContent, buttonLook, type ButtonLook } from './buttonLook'

/*
 * A button with a text label (docs/base-ui-target-api.md, Button and "Buttons"): Base UI's Button, with the look
 * of buttonLook.module.css.
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-pressed' | 'children' | 'color' | 'style' | 'type'>

export interface ButtonProps extends NativeProps, ButtonLook {
  /** Sets `aria-pressed` and shows the button pressed. */
  pressed?: boolean
  /** The icon before the label. */
  icon?: ReactNode
  /** The icon after the label. */
  endIcon?: ReactNode
  type?: 'button' | 'submit'
  children: ReactNode
}

export function Button({ variant, tone, size, pressed, icon, endIcon, type = 'button', className, children, ...props }: ButtonProps) {
  const look = buttonLook({ variant, tone, size, pressed })
  return (
    <BaseButton aria-pressed={pressed} data-tone={look.tone} className={className ? `${look.className} ${className}` : look.className} type={type} {...props}>
      {buttonContent(icon, children, endIcon)}
    </BaseButton>
  )
}
