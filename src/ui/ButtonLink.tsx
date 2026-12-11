import type { ComponentPropsWithRef, ReactNode } from 'react'
import { buttonContent, buttonLook, type ButtonKind } from './buttonLook'

/*
 * A link that looks like a button (docs/base-ui-target-api.md, ButtonLink). It is a plain <a> with the look of
 * buttonLook.module.css: Base UI's Button would give the <a> role="button", and this is a link.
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

export function ButtonLink({ kind = 'plain', icon, endIcon, external, className, children, ...props }: ButtonLinkProps) {
  const look = buttonLook(kind, {})
  return (
    <a className={className ? `${look.className} ${className}` : look.className} data-frameless={look.frameless ? '' : undefined} {...(external ? { rel: 'noopener noreferrer', target: '_blank' } : {})} {...props}>
      {buttonContent(icon, children, endIcon)}
    </a>
  )
}
