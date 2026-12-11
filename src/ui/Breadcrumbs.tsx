import { Children, isValidElement, useRef, useState, type ComponentPropsWithRef, type ReactNode } from 'react'

import { useT } from '../i18n/useT'
import styles from './Breadcrumbs.module.css'
import MoreHorizIcon from './icons/MoreHoriz'

/*
 * The path to the current place, each step a link but the last (docs/base-ui-target-api.md, Breadcrumbs): a list
 * of the steps with a slash between them. Past maxItems steps, the middle ones fold into a button that shows them,
 * as MUI's Breadcrumbs did.
 */

type NativeProps = Omit<ComponentPropsWithRef<'nav'>, 'aria-label' | 'children' | 'color' | 'style'>

export interface BreadcrumbsProps extends NativeProps {
  /** The path's name, its `aria-label`. */
  label: string
  /** Past this many steps, the middle ones fold into a button that shows them. */
  maxItems?: number
  children: ReactNode
}

export function Breadcrumbs({ label, maxItems, className, children, ...props }: BreadcrumbsProps) {
  const t = useT()
  const [expanded, setExpanded] = useState(false)
  const list = useRef<HTMLOListElement>(null)
  const steps = Children.toArray(children).filter(isValidElement).map((child, index) => <li key={`child-${index}`}>{child}</li>)
  const expand = () => {
    setExpanded(true)
    // The focus would be lost with the button, so it moves to the path's first step.
    list.current?.querySelector<HTMLElement>('a[href],button,[tabindex]')?.focus()
  }
  // The first and the last step stay; a path of two or fewer steps never folds.
  const shown = !expanded && maxItems !== undefined && steps.length > maxItems && steps.length > 2
    ? [steps[0], <li key="ellipsis"><button aria-label={t('common.ui.showPath')} className={styles.expand} onClick={expand} type="button"><MoreHorizIcon /></button></li>, steps[steps.length - 1]]
    : steps
  return (
    <nav aria-label={label} className={className ? `${styles.root} ${className}` : styles.root} {...props}>
      <ol className={styles.list} ref={list}>
        {shown.flatMap((step, index) => index < shown.length - 1 ? [step, <li aria-hidden className={styles.separator} key={`separator-${index}`}>/</li>] : [step])}
      </ol>
    </nav>
  )
}
