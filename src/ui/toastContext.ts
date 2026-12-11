import { createContext, useContext, type ReactNode } from 'react'
import type { AlertTone } from './Alert'

/* The toasts' state, shared by the parts in Toast.tsx and the callers that add toasts. */

export interface ToastOptions {
  message: ReactNode
  tone?: AlertTone
  /** Milliseconds before the toast closes by itself. */
  timeout: number
  /** A button in the toast; pressing it runs onClick and closes the toast. */
  action?: { label: string; onClick: () => void }
  /** Replaces the tone's icon. */
  icon?: ReactNode
  /** A milestone such as an approval or a merge: the toast is filled with its tone's colour. */
  milestone?: boolean
}

export interface ToastManager {
  /** Shows the toast in place of the one shown now. */
  add: (options: ToastOptions) => void
  close: () => void
}

export interface ToastState {
  toast: (ToastOptions & { key: number }) | null
  manager: ToastManager
}

export const ToastContext = createContext<ToastState | null>(null)

export function useToastState(): ToastState {
  const state = useContext(ToastContext)
  if (!state) throw new Error('Toasts need a ToastProvider around them.')
  return state
}

export function useToastManager(): ToastManager {
  return useToastState().manager
}

