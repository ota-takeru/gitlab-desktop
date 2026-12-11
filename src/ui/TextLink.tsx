import MuiLink from '@mui/material/Link'
import type { ComponentPropsWithRef, MouseEventHandler, ReactNode } from 'react'

/*
 * Text that looks like a link (docs/base-ui-target-api.md, TextLink): a <button> with onClick, or an <a> with href.
 * Underlined on hover. For now it is MUI's Link inside (D4 of docs/base-ui-migration.md).
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'children' | 'color' | 'onClick' | 'style' | 'type'>

export interface TextLinkProps extends NativeProps {
  /** Makes the link an <a> that goes to this address. */
  href?: string
  /** With href, opens the link outside the app: adds target="_blank" and rel="noopener noreferrer". */
  external?: boolean
  onClick?: MouseEventHandler<HTMLElement>
  /** Takes the colour of the text around it. */
  tone?: 'inherit'
  /** Keeps the text on one line, cut with an ellipsis. */
  truncate?: boolean
  children: ReactNode
}

const truncateSx = { display: 'block', maxWidth: '100%', textAlign: 'start' } as const

export function TextLink({ href, external, tone, truncate, children, ...props }: TextLinkProps) {
  const shared = { color: tone ?? 'primary', noWrap: truncate, sx: truncate ? truncateSx : undefined, underline: 'hover' } as const
  if (href !== undefined) {
    const anchorProps = props as ComponentPropsWithRef<'a'>
    return <MuiLink href={href} {...(external ? { rel: 'noopener noreferrer', target: '_blank' } : {})} {...shared} {...anchorProps}>{children}</MuiLink>
  }
  return <MuiLink component="button" type="button" {...shared} {...props}>{children}</MuiLink>
}
