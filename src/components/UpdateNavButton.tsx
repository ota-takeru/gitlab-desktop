import RestartAltRoundedIcon from '../ui/icons/RestartAltRounded'
import Box from '@mui/material/Box'
import { Button } from '../ui/Button'
import styles from './UpdateNavButton.module.css'
import Tooltip from '@mui/material/Tooltip'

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
    <Tooltip placement="right" title={collapsed ? t('common.update.navTooltip', { label, hint }) : hint}>
      <Box component="span" sx={{ alignItems: 'center', display: 'flex', flexShrink: 0, mt: 1 }}>
        <Button
          aria-label={t('common.update.navAriaLabel', { version })}
          className={collapsed ? styles.iconOnly : styles.wide}
          icon={collapsed ? undefined : <RestartAltRoundedIcon />}
          kind="primary"
          onClick={onClick}
        >
          {collapsed ? <RestartAltRoundedIcon fontSize="small" /> : label}
        </Button>
      </Box>
    </Tooltip>
  )
}
