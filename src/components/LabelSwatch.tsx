import type { ReactElement } from 'react'

import { frame } from '../ui/lines'
import styles from './LabelSwatch.module.css'

const labelColorPattern = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/iu

/**
 * The swatch of a GitLab label, the icon of its Tag. Its colour is GitLab data, shown only as a small swatch so
 * the text keeps the theme's contrast in both colour modes; a label without a known colour has no swatch.
 */
export function labelSwatch(color: string | null | undefined): ReactElement | undefined {
  if (!color || !labelColorPattern.test(color)) return undefined
  return <span aria-hidden className={`${frame()} ${styles.swatch}`} style={{ backgroundColor: color }} />
}
