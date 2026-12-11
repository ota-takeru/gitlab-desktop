import ListItemText from '@mui/material/ListItemText'
import type { ReactNode } from 'react'

/*
 * The text of a menu item with a second, muted line under it (docs/base-ui-target-api.md, Menu). For now it is
 * MUI's ListItemText inside (D4 of docs/base-ui-migration.md).
 */

export interface MenuItemTextProps {
  primary: ReactNode
  /** The muted line under the text. */
  secondary?: ReactNode
  /** Keeps the second line on one line, cut with an ellipsis. */
  truncate?: boolean
}

export function MenuItemText({ primary, secondary, truncate }: MenuItemTextProps) {
  return <ListItemText primary={primary} secondary={secondary} slotProps={truncate ? { secondary: { noWrap: true } } : undefined} />
}
