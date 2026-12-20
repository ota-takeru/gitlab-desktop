import { Toast } from '@base-ui/react/toast'
import { useMemo, type ReactElement, type ReactNode } from 'react'
import type { AlertTone } from './Alert'

/* Adding and closing toasts, for the callers inside a ToastProvider (Toast.tsx); Base UI's Toast holds them. */

export interface ToastOptions {
  message: ReactNode
  tone?: AlertTone
  /** Milliseconds before the toast closes by itself. */
  timeout: number
  /** A button in the toast; pressing it runs onClick and closes the toast. */
  action?: { label: string; onClick: () => void }
  /** Replaces the tone's icon. */
  icon?: ReactElement
  variant?: 'outline' | 'solid'
}

export interface ToastManager {
  /** Shows the toast in place of the one shown now. */
  add: (options: ToastOptions) => void
  close: () => void
}

/** What a toast keeps besides its message, tone and timeout. */
export type ToastData = Pick<ToastOptions, 'action' | 'icon' | 'variant'>

export function useToastManager(): ToastManager {
  // Base UI's add and close keep their identity, so the manager does too.
  const { add, close } = Toast.useToastManager<ToastData>()
  return useMemo(() => ({
    add: ({ message, tone, timeout, action, icon, variant }: ToastOptions) => {
      close()
      add({ data: { action, icon, variant }, description: message, timeout, type: tone ?? 'info' })
    },
    close: () => close(),
  }), [add, close])
}
