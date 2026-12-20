import type { ReactElement } from 'react'

import type { Align, Side } from '../../ui/overlayPlace'
import { PathTooltip as PathPopup } from '../../ui/PathTooltip'
import { splitPath } from './diffFileOrder'

interface PathTooltipProps {
  children: ReactElement
  /** What else there is to know about the row, such as its threads. */
  notes?: string[]
  /** The path before a rename. */
  oldPath?: string
  path: string | null
  side?: Side
  align?: Align
}

/** A whole path on hover, with the file's name set apart from its folders. Long paths break anywhere, as they have no spaces. */
export function PathTooltip(props: PathTooltipProps) {
  return props.path ? <PathTooltipContent {...props} path={props.path} /> : props.children
}

function PathTooltipContent({ children, notes, oldPath, path, side = 'right', align }: PathTooltipProps & { path: string }) {
  const { directory, name } = splitPath(path)
  return <PathPopup align={align} directory={directory} name={name} notes={notes} oldPath={oldPath} side={side}>{children}</PathPopup>
}
