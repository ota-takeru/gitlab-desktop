import MuiAlert from '@mui/material/Alert'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { useT } from '../i18n/useT'

/*
 * A message about the state of a screen or an action (docs/base-ui-target-api.md, Alert). For now it is MUI's
 * Alert inside (D4 of docs/base-ui-migration.md): s2-feedback-calls changes the call sites, s2-feedback-internals
 * the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'children' | 'color' | 'role' | 'style'>

export type AlertTone = 'info' | 'success' | 'warning' | 'error'

export interface AlertProps extends NativeProps {
  tone: AlertTone
  /** Shown at the end, such as a retry button. */
  action?: ReactNode
  /** Adds a close button, named from the app's messages. */
  onClose?: () => void
  /** Replaces the tone's icon; false shows none. */
  icon?: ReactNode | false
  /** How a screen reader announces it: assertive (role="alert", the default) or polite (role="status"). */
  live?: 'assertive' | 'polite'
  /** Square corners, for a bar across the full width of its container, such as the top of the window. */
  banner?: boolean
  children: ReactNode
}

const bannerSx = { borderRadius: 0 } as const

export function Alert({ tone, live, banner, children, ...props }: AlertProps) {
  const t = useT()
  return (
    <MuiAlert closeText={t('common.ui.close')} role={live === 'polite' ? 'status' : 'alert'} severity={tone} sx={banner ? bannerSx : undefined} {...props}>
      {children}
    </MuiAlert>
  )
}
