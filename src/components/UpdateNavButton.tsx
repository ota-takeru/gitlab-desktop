import iconStyles from '../ui/icon.module.css'
import RestartAltRoundedIcon from '../ui/icons/RestartAltRounded'
import { Button } from '../ui/Button'
import styles from './UpdateNavButton.module.css'
import { Tooltip } from '../ui/Tooltip'

import { useT } from '../i18n/useT'

export interface UpdateNavButtonProps {
  collapsed: boolean
  onClick: () => void
  version: string
}

/** The navigation's install action for a found update: always in view, above the settings. */
export function UpdateNavButton({ collapsed, onClick, version }: UpdateNavButtonProps) {
  const t = useT()
  const label = t('common.update.navLabel', { version })
  const hint = t('common.update.installHint')
  return (
    <Tooltip side="right" content={collapsed ? t('common.update.navTooltip', { label, hint }) : hint}>
      <span className={styles.slot}>
        <Button
          aria-label={t('common.update.navAriaLabel', { version })}
          className={collapsed ? styles.iconOnly : styles.wide}
          icon={collapsed ? undefined : <RestartAltRoundedIcon />}
          variant="solid"
          onClick={onClick}
        >
          {collapsed ? <RestartAltRoundedIcon className={iconStyles.lg} /> : label}
        </Button>
      </span>
    </Tooltip>
  )
}
