import { Tooltip } from '../ui/Tooltip'
import type { MouseEvent, ReactNode } from 'react'

import type { PlacePalette } from '../tokens'
import { useT } from '../i18n/useT'
import { navItem } from '../ui/navItem'
import { Pressable } from '../ui/Pressable'
import { Body } from '../ui/Text'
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
  return <Tooltip side="right" content={disabled ? t('common.nav.requiresConnection') : collapsed || title !== label ? title : ''}>
    <li className={styles.entry}>
    <Pressable aria-current={selected && expanded === undefined ? 'page' : undefined} aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : 'dialog'} aria-label={title} className={[navItem, styles.item, collapsed ? styles.collapsed : styles.expanded, place ? styles[place] : ''].join(' ')} data-selected={selected ? 'true' : undefined} disabled={disabled} onClick={onClick}>
      <div className={[styles.icon, place ? styles.placeIcon : selected ? styles.selectedIcon : ''].join(' ')}>{icon}</div>
      {collapsed ? null : <div className={styles.labelBox}><Body truncate weight={selected ? 'bold' : 'medium'}>{label}</Body></div>}
      {collapsed || !trailing ? null : <span className={styles.trailing}>{trailing}</span>}
    </Pressable>
    </li>
  </Tooltip>
}
