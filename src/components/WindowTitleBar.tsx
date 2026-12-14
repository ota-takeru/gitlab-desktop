import { useEffect, useState } from 'react'
import { useT } from '../i18n/useT'
import { closeWindow, minimizeWindow, toggleMaximizeWindow, watchMaximized } from '../lib/appWindow'
import CloseRoundedIcon from '../ui/icons/CloseRounded'
import CropSquareRoundedIcon from '../ui/icons/CropSquareRounded'
import FilterNoneRoundedIcon from '../ui/icons/FilterNoneRounded'
import RemoveRoundedIcon from '../ui/icons/RemoveRounded'
import { IconButton } from '../ui/IconButton'
import styles from './WindowTitleBar.module.css'

/**
 * The top row of the page, in place of the system title bar: empty space to drag the window by (a double click
 * maximizes it), and the window's buttons at the right, drawn like the app's other icon buttons. It has no title: the
 * sidebar's header row, beside it at the same height, is the rest of the window's top edge.
 */
export function WindowTitleBar() {
  const t = useT()
  const [maximized, setMaximized] = useState(false)
  useEffect(() => watchMaximized(setMaximized), [])
  return (
    <div className={styles.bar} data-tauri-drag-region>
      <div className={styles.controls}>
        <IconButton label={t('app.window.minimize')} onClick={() => void minimizeWindow()}><RemoveRoundedIcon /></IconButton>
        <IconButton label={maximized ? t('app.window.restore') : t('app.window.maximize')} onClick={() => void toggleMaximizeWindow()}>
          {maximized ? <FilterNoneRoundedIcon className={styles.restore} /> : <CropSquareRoundedIcon />}
        </IconButton>
        <IconButton label={t('app.window.close')} onClick={() => void closeWindow()} tone="danger"><CloseRoundedIcon /></IconButton>
      </div>
    </div>
  )
}
