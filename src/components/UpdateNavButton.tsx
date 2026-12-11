import RestartAltRoundedIcon from '../ui/icons/RestartAltRounded'
import Box from '@mui/material/Box'
import MuiButton from '@mui/material/Button'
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
        <MuiButton
          aria-label={t('common.update.navAriaLabel', { version })}
          fullWidth
          onClick={onClick}
          startIcon={collapsed ? undefined : <RestartAltRoundedIcon />}
          sx={collapsed ? { minWidth: 0, px: 0 } : { justifyContent: 'flex-start' }}
          variant="contained"
        >
          {collapsed ? <RestartAltRoundedIcon fontSize="small" /> : label}
        </MuiButton>
      </Box>
    </Tooltip>
  )
}
