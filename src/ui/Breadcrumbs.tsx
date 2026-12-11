import MuiBreadcrumbs from '@mui/material/Breadcrumbs'
import type { ComponentPropsWithRef, ReactNode } from 'react'

import { useT } from '../i18n/useT'

/*
 * The path to the current place, each step a link but the last (docs/base-ui-target-api.md, Breadcrumbs). For
 * now it is MUI's Breadcrumbs inside (D4 of docs/base-ui-migration.md): s2-navigation-calls changes the call
 * sites, s2-navigation-internals the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'nav'>, 'aria-label' | 'children' | 'color' | 'style'>

export interface BreadcrumbsProps extends NativeProps {
  /** The path's name, its `aria-label`. */
  label: string
  /** Past this many steps, the middle ones fold into a button that shows them. */
  maxItems?: number
  children: ReactNode
}

// The text is body2, the size of the rows beside it.
const sx = { typography: 'body2' }

export function Breadcrumbs({ label, maxItems, children, ...props }: BreadcrumbsProps) {
  const t = useT()
  return <MuiBreadcrumbs aria-label={label} expandText={t('common.ui.showPath')} maxItems={maxItems} sx={sx} {...props}>{children}</MuiBreadcrumbs>
}
