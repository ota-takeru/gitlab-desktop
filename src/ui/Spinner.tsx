import CircularProgress from '@mui/material/CircularProgress'
import type { ComponentPropsWithRef } from 'react'

/*
 * A spinning ring for work in progress (docs/base-ui-target-api.md, Spinner). For now it is MUI's
 * CircularProgress inside (D4 of docs/base-ui-migration.md): s2-feedback-internals changes the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-label' | 'children' | 'color' | 'role' | 'style'>

export interface SpinnerProps extends NativeProps {
  /** The diameter in px. */
  size?: 16 | 20
  /** The progress bar's name, when no text beside it says what is loading. */
  label?: string
}

export function Spinner({ size = 20, label, ...props }: SpinnerProps) {
  return <CircularProgress aria-label={label} size={size} {...props} />
}
