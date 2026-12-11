import { Toast, type ToastObject } from '@base-ui/react/toast'
import { useEffect, type ReactNode } from 'react'
import alert from './Alert.module.css'
import { AlertParts, type AlertTone } from './Alert'
import { Button } from './Button'
import styles from './Toast.module.css'
import { useToastManager, type ToastData } from './toastContext'

/*
 * Toasts: notices that float at the bottom of the window and close by themselves (docs/base-ui-target-api.md,
 * ToastViewport). ToastProvider holds them, useToastManager (toastContext.ts) adds them, and ToastViewport shows
 * them, one at a time, with Base UI's Toast parts and the look of Alert.
 */

export function ToastProvider({ children }: { children: ReactNode }) {
  return <Toast.Provider limit={1}>{children}</Toast.Provider>
}

export interface ToastViewportProps {
  /** The name of the region the toasts appear in, from the app's messages. */
  label: string
}

export function ToastViewport({ label }: ToastViewportProps) {
  const { toasts } = Toast.useToastManager<ToastData>()
  const { close } = useToastManager()
  const shown = toasts.some((toast) => toast.transitionStatus !== 'ending')
  // Escape closes the toast wherever the focus is, as MUI's Snackbar did, unless something else took the key.
  useEffect(() => {
    if (!shown) return undefined
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) close() }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [close, shown])
  return (
    <Toast.Portal>
      <Toast.Viewport aria-label={label} className={styles.viewport}>
        {toasts.map((toast) => <ToastItem key={toast.id} close={close} toast={toast} />)}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

function ToastItem({ toast, close }: { toast: ToastObject<ToastData>; close: () => void }) {
  const tone = (toast.type ?? 'info') as AlertTone
  const { action, icon, milestone } = toast.data ?? {}
  return (
    <Toast.Root className={[alert.alert, alert.floating, milestone && alert.filled, styles.toast].filter(Boolean).join(' ')} data-kind={milestone ? 'milestone' : 'ordinary'} data-tone={tone} swipeDirection={[]} toast={toast}>
      <AlertParts
        action={action ? <Button kind="neutral" onClick={() => { action.onClick(); close() }}>{action.label}</Button> : undefined}
        icon={icon}
        message={<Toast.Description className={alert.message} render={<div />} />}
        onClose={close}
        tone={tone}
      />
    </Toast.Root>
  )
}
