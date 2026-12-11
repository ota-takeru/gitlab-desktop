import MuiAlert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useT } from '../i18n/useT'
import { Button } from './Button'
import { ToastContext, useToastState, type ToastOptions, type ToastState } from './toastContext'

/*
 * Toasts: notices that float at the bottom of the window and close by themselves (docs/base-ui-target-api.md,
 * ToastViewport). ToastProvider holds them, useToastManager (toastContext.ts) adds them, and ToastViewport shows
 * them, as Base UI's Toast parts do. For now it is MUI's Snackbar inside, showing one toast at a time (D4 of
 * docs/base-ui-migration.md): s2-feedback-internals moves it to Base UI's Toast.
 */

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState['toast']>(null)
  const add = useCallback((options: ToastOptions) => setToast({ ...options, key: Date.now() }), [])
  const close = useCallback(() => setToast(null), [])
  const manager = useMemo(() => ({ add, close }), [add, close])
  const value = useMemo(() => ({ manager, toast }), [manager, toast])
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

export interface ToastViewportProps {
  /** The name of the region the toasts appear in, from the app's messages. */
  label: string
}

export function ToastViewport({ label }: ToastViewportProps) {
  const { manager, toast } = useToastState()
  const t = useT()
  return (
    <Snackbar aria-label={label} anchorOrigin={{ horizontal: 'center', vertical: 'bottom' }} autoHideDuration={toast?.timeout} key={toast?.key} onClose={(_, reason) => { if (reason !== 'clickaway') manager.close() }} open={toast !== null} role="region">
      <MuiAlert
        action={toast?.action ? <Button kind="neutral" onClick={() => { toast.action?.onClick(); manager.close() }}>{toast.action.label}</Button> : undefined}
        closeText={t('common.ui.close')}
        data-kind={toast?.milestone ? 'milestone' : 'ordinary'}
        icon={toast?.icon}
        onClose={manager.close}
        severity={toast?.tone ?? 'info'}
        variant={toast?.milestone ? 'filled' : 'outlined'}
      >
        {toast?.message}
      </MuiAlert>
    </Snackbar>
  )
}
