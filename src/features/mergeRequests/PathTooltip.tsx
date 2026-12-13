import type { ReactElement } from 'react'

import type { Align, Side } from '../../ui/overlayPlace'
import { Tooltip } from '../../ui/Tooltip'
import { splitPath } from './diffFileOrder'
import { textClass } from '../../ui/textClass'
import styles from './PathTooltip.module.css'

/** A whole path on hover, with the file's name set apart from its folders. Long paths break anywhere, as they have no spaces. */
export function PathTooltip({ children, notes, oldPath, path, side = 'right', align }: {
  children: ReactElement
  /** What else there is to know about the row, such as its threads. */
  notes?: string[]
  /** The path before a rename. */
  oldPath?: string
  path: string | null
  side?: Side
  align?: Align
}) {
  if (!path) return children
  const { directory, name } = splitPath(path)
  // A scroll under a still pointer hands the tooltip to the row now under the pointer, keeping up with the rows passing by.
  return <Tooltip align={align} describes scrollHandoff side={side} wide content={<>
    <div className={`${textClass(undefined, { mono: true })} ${styles.path}`} dir="ltr">
      {oldPath ? <div className={styles.folder}>{oldPath} →</div> : null}
      {directory ? <div className={styles.folder}>{directory}/</div> : null}
      <div className={textClass(undefined, { weight: 'bold' })}>{name}</div>
    </div>
    {notes?.map((note) => <div key={note}>{note}</div>)}
  </>}>{children}</Tooltip>
}
