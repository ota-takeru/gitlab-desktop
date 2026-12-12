import DarkModeOutlinedIcon from '../ui/icons/DarkModeOutlined'
import InsightsOutlinedIcon from '../ui/icons/InsightsOutlined'
import LightModeOutlinedIcon from '../ui/icons/LightModeOutlined'
import RateReviewOutlinedIcon from '../ui/icons/RateReviewOutlined'
import ReportProblemOutlinedIcon from '../ui/icons/ReportProblemOutlined'
import TimelineOutlinedIcon from '../ui/icons/TimelineOutlined'
import WidgetsOutlinedIcon from '../ui/icons/WidgetsOutlined'
import { IconButton } from '../ui/IconButton'
import { NavList } from '../ui/NavList'
import type { ReactNode } from 'react'

import type { MessageKey } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import { ClientNavItem } from './ClientNavItem'
import { Row } from './Row'
import styles from './AppShell.module.css'
import { hairline } from '../ui/lines'
import { Meta } from '../ui/Text'

export type PageKey =
  | 'overview'
  | 'merge-requests'
  | 'issues'
  | 'pipelines'
  | 'catalog'

interface AppShellProps {
  children: ReactNode
  mode: 'light' | 'dark'
  onModeChange: () => void
  onPageChange: (page: PageKey) => void
  page: PageKey
}

const primaryNav = [
  { key: 'overview', label: 'common.shell.overview', icon: InsightsOutlinedIcon },
  { key: 'merge-requests', label: 'common.shell.mergeRequests', icon: RateReviewOutlinedIcon },
  { key: 'issues', label: 'common.shell.issues', icon: ReportProblemOutlinedIcon },
  { key: 'pipelines', label: 'common.shell.pipelines', icon: TimelineOutlinedIcon },
] as const satisfies ReadonlyArray<{ key: PageKey; label: MessageKey; icon: typeof InsightsOutlinedIcon }>

/** Development-only frame around the UI catalog, laid out like the client's navigation. */
export function AppShell({ children, mode, onModeChange, onPageChange, page }: AppShellProps) {
  const t = useT()
  return (
    <div className={styles.shell}>
      <aside className={`${hairline('right', { position: false })} ${styles.aside}`}>
        <nav className={styles.nav} aria-label={t('common.shell.devNavigation')}>
          <NavList>
            {primaryNav.map(({ icon: Icon, key, label }) => (
              <ClientNavItem collapsed={false} icon={<Icon />} key={key} label={t(label)} onClick={() => onPageChange(key)} selected={page === key} title={t(label)} />
            ))}
          </NavList>
          <hr className={`${hairline('top')} ${styles.divider}`} />
          <NavList>
            <ClientNavItem collapsed={false} icon={<WidgetsOutlinedIcon />} label={t('common.shell.catalog')} onClick={() => onPageChange('catalog')} selected={page === 'catalog'} title={t('common.shell.catalog')} />
          </NavList>
        </nav>
        <Row className={`${hairline('top')} ${styles.foot}`}>
          <Meta>{t('common.shell.devScreen')}</Meta>
          <IconButton label={mode === 'dark' ? t('common.shell.switchToLight') : t('common.shell.switchToDark')} onClick={onModeChange} tooltip>
              {mode === 'dark' ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
            </IconButton>
        </Row>
      </aside>
      <main className={styles.main}>
        {children}
      </main>
    </div>
  )
}
