import Box from '@mui/material/Box'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import type { MouseEvent, ReactNode } from 'react'

import type { PlacePalette } from '../theme'
import { useT } from '../i18n/useT'
import { navItem } from '../ui/navItem'
import { Pressable } from '../ui/Pressable'
import styles from './ClientNavItem.module.css'

/**
 * A place in the client's navigation: icon and label, or the icon alone with a tooltip while collapsed.
 * With `expanded` it opens a panel over the page instead of going to a place.
 * `trailing` sits at the end of the row while the label shows, such as a count.
 * `place` colours the icon, and the selected row with a tint of it, so each place is found by colour too.
 */
export function ClientNavItem({ collapsed, disabled = false, expanded, icon, label, onClick, place, selected, title, trailing }: { collapsed: boolean; disabled?: boolean; expanded?: boolean; icon: ReactNode; label: string; onClick: (event: MouseEvent<HTMLElement>) => void; place?: keyof PlacePalette; selected: boolean; title: string; trailing?: ReactNode }) {
  const t = useT()
  // A disabled button gets no pointer events, so the tooltip listens on a wrapper, which is also the item of the navigation list.
  return <Tooltip placement="right" title={disabled ? t('common.nav.requiresConnection') : collapsed || title !== label ? title : ''}>
    <Box component="li" sx={{ display: 'block', listStyle: 'none' }}>
    <Pressable aria-current={selected && expanded === undefined ? 'page' : undefined} aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : 'dialog'} aria-label={title} className={[navItem, styles.item, collapsed ? styles.collapsed : styles.expanded, place ? styles[place] : ''].join(' ')} data-selected={selected ? 'true' : undefined} disabled={disabled} onClick={onClick}>
      <Box sx={{ color: place ? `place.${place}` : selected ? 'primary.main' : 'inherit', display: 'inline-flex', flexShrink: 0, justifyContent: collapsed ? 'center' : 'flex-start', minWidth: collapsed ? 0 : 30, '& .MuiSvgIcon-root': { fontSize: 18 } }}>{icon}</Box>
      {collapsed ? null : <Box sx={{ flex: '1 1 auto', m: 0, minWidth: 0 }}><Typography noWrap sx={{ display: 'block', fontWeight: selected ? 600 : 500 }} variant="body2">{label}</Typography></Box>}
      {collapsed || !trailing ? null : <Box component="span" sx={{ alignItems: 'center', display: 'flex', flexShrink: 0, ml: 1 }}>{trailing}</Box>}
    </Pressable>
    </Box>
  </Tooltip>
}
