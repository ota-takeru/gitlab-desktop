import { Tooltip } from '../ui/Tooltip'
import { useId, type MouseEvent, type ReactElement, type ReactNode } from 'react'

import type { PlacePalette } from '../tokens'
import { useT } from '../i18n/useT'
import { navItem } from '../ui/navItem'
import { Pressable } from '../ui/Pressable'
import { Body } from '../ui/Text'
import styles from './ClientNavItem.module.css'

/**
 * A place in the client's navigation: icon and label, or the icon alone with a tooltip while collapsed.
 * With `trigger` it opens a panel over the page instead of going to a place: `trigger` renders the item's button as
 * the panel's trigger, such as src/ui's PopoverTrigger, which tells that it opens the panel and whether it is open.
 * `trailing` sits at the end of the row while the label shows, such as a count.
 * `place` colours the icon, and the selected row with a tint of it, so each place is found by colour too.
 * Disabled, the button is described by why, since the tooltip that tells it can't be reached from the button.
 */
export function ClientNavItem({ collapsed, disabled = false, icon, label, onClick, place, selected, title, trailing, trigger }: { collapsed: boolean; disabled?: boolean; icon: ReactNode; label: string; onClick?: (event: MouseEvent<HTMLElement>) => void; place?: keyof PlacePalette; selected: boolean; title: string; trailing?: ReactNode; trigger?: (button: ReactElement) => ReactElement }) {
  const t = useT()
  const reasonId = useId()
  // A disabled button gets no pointer events, so the tooltip listens on a wrapper, which is also the item of the navigation list.
  return <Tooltip side="right" content={disabled ? t('common.nav.requiresConnection') : collapsed || title !== label ? title : ''}>
    <li className={styles.entry}>
    {(trigger ?? ((button: ReactElement) => button))(<Pressable aria-current={selected && !trigger ? 'page' : undefined} aria-describedby={disabled ? reasonId : undefined} aria-label={title} className={[navItem, styles.item, collapsed ? styles.collapsed : styles.expanded, place ? styles[place] : ''].join(' ')} data-selected={selected ? 'true' : undefined} disabled={disabled} onClick={onClick}>
      <div className={[styles.icon, place ? styles.placeIcon : selected ? styles.selectedIcon : ''].join(' ')}>{icon}</div>
      {collapsed ? null : <div className={styles.labelBox}><Body truncate weight={selected ? 'bold' : 'medium'}>{label}</Body></div>}
      {collapsed || !trailing ? null : <span className={styles.trailing}>{trailing}</span>}
    </Pressable>)}
    {disabled ? <span className={styles.visuallyHidden} id={reasonId}>{t('common.nav.requiresConnection')}</span> : null}
    </li>
  </Tooltip>
}
