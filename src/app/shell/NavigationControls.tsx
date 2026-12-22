import { useT } from '../../i18n/useT'
import { IconButton } from '../../ui/IconButton'
import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import ArrowForwardRoundedIcon from '../../ui/icons/ArrowForwardRounded'
import MenuOpenRoundedIcon from '../../ui/icons/MenuOpenRounded'
import MenuRoundedIcon from '../../ui/icons/MenuRounded'
import styles from './NavigationControls.module.css'

export interface NavigationControlsProps {
  canGoBack: boolean
  canGoForward: boolean
  onStep: (direction: 'back' | 'forward') => void
  /** Nothing while no sidebar is shown, as under a maximized diff. */
  sidebar?: { collapsed: boolean; onToggle: () => void }
}

/**
 * The buttons over the window's top left corner, opposite WindowTitleBar. They stay in one place whether the sidebar
 * is expanded, folded, or lies over the page while the pointer rests on it.
 */
export function NavigationControls({ canGoBack, canGoForward, onStep, sidebar }: NavigationControlsProps) {
  const t = useT()
  const toggleLabel = sidebar?.collapsed ? t('app.nav.expand') : t('app.nav.collapse')
  // A button that reaches the end of the history keeps the focus.
  return (
    <div className={styles.controls} data-tauri-drag-region>
      {sidebar ? <IconButton className={styles.toggle} label={toggleLabel} onClick={sidebar.onToggle} tooltip>
        {sidebar.collapsed ? <MenuRoundedIcon /> : <MenuOpenRoundedIcon />}
      </IconButton> : null}
      <IconButton disabled={!canGoBack} focusableWhenDisabled label={t('app.nav.back')} onClick={() => onStep('back')} tooltip={`${t('app.nav.back')} (Alt+←)`}><ArrowBackRoundedIcon /></IconButton>
      <IconButton disabled={!canGoForward} focusableWhenDisabled label={t('app.nav.forward')} onClick={() => onStep('forward')} tooltip={`${t('app.nav.forward')} (Alt+→)`}><ArrowForwardRoundedIcon /></IconButton>
    </div>
  )
}
