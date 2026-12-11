import MuiButton from '@mui/material/Button'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { muiLook, type ButtonKind } from './buttonLook'

/*
 * A button with a text label (docs/base-ui-target-api.md, Button and "Buttons"). For now it is MUI's Button
 * inside (D4 of docs/base-ui-migration.md): this step changes the call sites, s2-actions-internals the inside.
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

const mutedSx = { borderColor: 'surface.borderStrong', color: 'text.secondary' } as const

export function Button({ kind = 'plain', danger, compact, pressed, tone, icon, endIcon, children, ...props }: ButtonProps) {
  const look = muiLook(kind, danger, pressed)
  return (
    <MuiButton aria-pressed={pressed} endIcon={endIcon} size={compact ? 'dense' : 'small'} startIcon={icon} {...look} color={tone === 'success' ? 'success' : tone === 'muted' ? 'inherit' : look.color} sx={tone === 'muted' ? mutedSx : undefined} {...props}>
      {children}
    </MuiButton>
  )
}
