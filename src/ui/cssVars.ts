import type { CSSProperties } from 'react'

export type CSSVariables = Record<`--${string}`, string | number>

/** Only custom properties cross from measured layout into a CSS Module. */
export function cssVars(values: CSSVariables | undefined): CSSProperties | undefined {
  return values
}
