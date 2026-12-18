import type { CSSProperties } from 'react'

/** The separator sits directly in the column that consumes this property. */
export function columnStyle(width: number) {
  return { '--column-width': `${width}px` } as CSSProperties
}
