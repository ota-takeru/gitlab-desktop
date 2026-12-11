import MuiButton from '@mui/material/Button'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { muiLook, type ButtonKind } from './buttonLook'

/*
 * A link that looks like a button (docs/base-ui-target-api.md, ButtonLink). For now it is MUI's Button with an
 * href inside (D4 of docs/base-ui-migration.md): this step changes the call sites, s2-actions-internals the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'a'>, 'children' | 'color' | 'href' | 'rel' | 'style' | 'target'>

export interface ButtonLinkProps extends NativeProps {
  href: string
  kind?: Exclude<ButtonKind, 'quiet'>
  /** The icon before the label. */
  icon?: ReactNode
  /** The icon after the label. */
  endIcon?: ReactNode
  /** Opens the link outside the app: adds target="_blank" and rel="noopener noreferrer". */
  external?: boolean
  children: ReactNode
}

export function ButtonLink({ kind = 'plain', icon, endIcon, external, children, ...props }: ButtonLinkProps) {
  return (
    <MuiButton endIcon={endIcon} startIcon={icon} {...muiLook(kind, false, false)} {...(external ? { rel: 'noopener noreferrer', target: '_blank' } : {})} {...props}>
      {children}
    </MuiButton>
  )
}
