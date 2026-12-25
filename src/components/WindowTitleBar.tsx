import { useEffect, useState } from 'react'
import { windowControls } from '../app/commands/useOutsideClick'
import { useT } from '../i18n/useT'
import { closeWindow, minimizeWindow, toggleMaximizeWindow, watchMaximized } from '../lib/appWindow'
import CloseRoundedIcon from '../ui/icons/CloseRounded'
import CropSquareRoundedIcon from '../ui/icons/CropSquareRounded'
import FilterNoneRoundedIcon from '../ui/icons/FilterNoneRounded'
import RemoveRoundedIcon from '../ui/icons/RemoveRounded'
import { IconButton } from '../ui/IconButton'
import styles from './WindowTitleBar.module.css'

/**
 * In place of the system title bar, the window's buttons over the page's top right corner, with the app's icons and the
 * system's click areas, which fill the corner to the window's edges. It has no title or row of its own: a screen's top
 * row beside them and the sidebar's header row are the window's top edge, to drag it by (a double click maximizes it).
 */
export function WindowTitleBar() {
  const t = useT()
  const [maximized, setMaximized] = useState(false)
  useEffect(() => watchMaximized(setMaximized), [])
  return (
    <div className={styles.bar} {...windowControls}>
      <IconButton label={t('app.window.minimize')} onClick={() => void minimizeWindow()} size="caption"><RemoveRoundedIcon /></IconButton>
      <IconButton label={maximized ? t('app.window.restore') : t('app.window.maximize')} onClick={() => void toggleMaximizeWindow()} size="caption">
        {maximized ? <FilterNoneRoundedIcon className={styles.restore} /> : <CropSquareRoundedIcon />}
      </IconButton>
      <IconButton label={t('app.window.close')} onClick={() => void closeWindow()} size="caption" tone="danger"><CloseRoundedIcon /></IconButton>
    </div>
  )
}
