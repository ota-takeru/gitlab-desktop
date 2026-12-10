import type { Theme } from '@mui/material/styles'
import { createContext } from 'react'

/** Over the whole window, with the same elements, so open comment editors and opened lines stay as they are. The diff takes the window's height and scrolls inside it. */
export const MAXIMIZED_SX = { '--detail-header-height': '0px', '--diff-panel-height': '0px', bgcolor: 'background.default', display: 'flex', flexDirection: 'column', inset: 0, overflow: 'hidden', p: 1, position: 'fixed', zIndex: (theme: Theme) => theme.zIndex.drawer + 1 } as const

/** A maximized view held above the diff: it covers the window with what is around the diff too, and stays maximized while the diff under it is replaced. */
export const DiffMaximizeContext = createContext<{ maximized: boolean; setMaximized: (update: (value: boolean) => boolean) => void } | null>(null)
