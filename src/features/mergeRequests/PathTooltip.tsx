import Box from '@mui/material/Box'
import type { ReactElement } from 'react'

import type { Align, Side } from '../../ui/overlayPlace'
import { Tooltip } from '../../ui/Tooltip'
import { splitPath } from './diffFileOrder'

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
    <Box dir="ltr" sx={{ fontFamily: 'code.fontFamily', overflowWrap: 'anywhere' }}>
      {oldPath ? <Box sx={{ opacity: 0.72 }}>{oldPath} →</Box> : null}
      {directory ? <Box sx={{ opacity: 0.72 }}>{directory}/</Box> : null}
      <Box sx={{ fontWeight: 600 }}>{name}</Box>
    </Box>
    {notes?.map((note) => <Box key={note}>{note}</Box>)}
  </>}>{children}</Tooltip>
}
