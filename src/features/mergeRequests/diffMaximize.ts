import { createContext } from 'react'

import styles from './diffMaximize.module.css'

/** Over the whole window, with the same elements, so open comment editors and opened lines stay as they are. The diff takes the window's height and scrolls inside it. As a class name. */
export const maximizedView = styles.maximized

/** A maximized view held above the diff: it covers the window with what is around the diff too, and stays maximized while the diff under it is replaced. */
export const DiffMaximizeContext = createContext<{ maximized: boolean; setMaximized: (update: (value: boolean) => boolean) => void } | null>(null)
