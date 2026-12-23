import { Toast } from '@base-ui/react/toast'
import { useMemo, type ReactElement, type ReactNode } from 'react'
import type { AlertTone } from './Alert'

/* Adding and closing toasts, for the callers inside a ToastProvider (Toast.tsx); Base UI's Toast holds them. */

export interface ToastOptions {
  message: ReactNode
  tone?: AlertTone
  /** Milliseconds before the toast closes by itself; 0 keeps it until it is closed. */
  timeout: number
  /** A button in the toast; pressing it runs onClick and closes the toast. */
  action?: { label: string; onClick: () => void }
  /**
   * Adds a close button beside the action, which otherwise takes its place, and is told when the user closes the
   * toast with it or with Escape: not when the action, another toast or the caller closes it.
   */
  onDismiss?: () => void
  /** Replaces the tone's icon. */
  icon?: ReactElement
  variant?: 'outline' | 'solid'
}

export interface ToastManager {
  /** Shows the toast in place of the one shown now, and returns what closes this one. */
  add: (options: ToastOptions) => () => void
  close: () => void
}

/** What a toast keeps besides its message, tone and timeout. */
export type ToastData = Pick<ToastOptions, 'action' | 'icon' | 'onDismiss' | 'variant'>

export function useToastManager(): ToastManager {
  // Base UI's add and close keep their identity, so the manager does too.
  const { add, close } = Toast.useToastManager<ToastData>()
  return useMemo(() => ({
    add: ({ message, tone, timeout, action, icon, onDismiss, variant }: ToastOptions) => {
      close()
      const id = add({ data: { action, icon, onDismiss, variant }, description: message, timeout, type: tone ?? 'info' })
      return () => close(id)
    },
    close: () => close(),
  }), [add, close])
}
