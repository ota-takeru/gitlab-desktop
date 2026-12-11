import Box from '@mui/material/Box'
import type { ReactElement } from 'react'

import { frame } from './hairline'

const labelColorPattern = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/iu

/**
 * The swatch of a GitLab label, the icon of its Tag. Its colour is GitLab data, shown only as a small swatch so
 * the text keeps the theme's contrast in both colour modes; a label without a known colour has no swatch.
 */
export function labelSwatch(color: string | null | undefined): ReactElement | undefined {
  if (!color || !labelColorPattern.test(color)) return undefined
  return <Box aria-hidden component="span" sx={{ bgcolor: color, ...frame(), borderRadius: '50%', flexShrink: 0, height: 10, width: 10 }} />
}
