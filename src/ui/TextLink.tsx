import type { ComponentPropsWithRef, MouseEventHandler, ReactNode } from 'react'
import styles from './TextLink.module.css'

/*
 * Text that looks like a link (docs/base-ui-target-api.md, TextLink): a <button> with onClick, or an <a> with href.
 * Underlined on hover.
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

export function TextLink({ href, external, tone, truncate, className, children, ...props }: TextLinkProps) {
  const names = (element: string | false) => [styles.root, element, tone === 'inherit' && styles.inherit, truncate && styles.truncate, className].filter(Boolean).join(' ')
  if (href !== undefined) {
    const anchorProps = props as ComponentPropsWithRef<'a'>
    return <a className={names(false)} href={href} {...(external ? { rel: 'noopener noreferrer', target: '_blank' } : {})} {...anchorProps}>{children}</a>
  }
  return <button className={names(styles.button)} type="button" {...props}>{children}</button>
}

export function ActionLink(props: Omit<TextLinkProps, 'href' | 'external' | 'className' | 'truncate'>) {
  return <TextLink {...props} className={styles.action} />
}
