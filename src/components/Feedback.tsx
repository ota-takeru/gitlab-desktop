import CheckCircleRoundedIcon from '../ui/icons/CheckCircleRounded'
import { Button } from '../ui/Button'
import { ToastProvider, ToastViewport } from '../ui/Toast'
import { useToastManager } from '../ui/toastContext'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../ui/Dialog'
import { useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

import { useT } from '../i18n/useT'
import { FeedbackContext, type Choice, type ConfirmOptions, type Feedback, type NotifyOptions } from './feedbackContext'
import { Body } from '../ui/Text'
import styles from './Feedback.module.css'

export type { Choice, ChoiceOptions, ConfirmOptions, NotifyOptions } from './feedbackContext'

/** Changes the confirmations asked inside it, for example to add a warning that applies to the whole area. */
export function ConfirmScope({ children, confirm }: { children: ReactNode; confirm: Feedback['confirm'] }) {
  const { choose, notify } = useContext(FeedbackContext)
  const value = { choose, confirm, notify }
  return <FeedbackContext.Provider value={value}>{children}</FeedbackContext.Provider>
}

/** One themed confirmation dialog and one notice at a time for the whole client. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  return <ToastProvider><FeedbackState>{children}</FeedbackState></ToastProvider>
}

function FeedbackState({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<ConfirmOptions & { alternativeLabel?: string } | null>(null)
  const resolveRef = useRef<((value: Choice) => void) | null>(null)
  const toasts = useToastManager()
  const t = useT()

  const choose = useCallback((options: ConfirmOptions & { alternativeLabel?: string }) => new Promise<Choice>((resolve) => {
    resolveRef.current?.('cancel')
    resolveRef.current = resolve
    setPending(options)
  }), [])
  const confirm = useCallback(async (options: ConfirmOptions) => await choose(options) === 'confirm', [choose])
  const settle = (value: Choice) => {
    resolveRef.current?.(value)
    resolveRef.current = null
    setPending(null)
  }
  const notify = useCallback(({ actionLabel, celebrate, message, onAction, onDismiss, persistent, severity }: NotifyOptions) => toasts.add({
    action: onAction ? { label: actionLabel ?? t('common.feedback.undo'), onClick: onAction } : undefined,
    icon: celebrate && severity === 'success' ? <CelebrationMark /> : undefined,
    message,
    onDismiss,
    timeout: persistent ? 0 : onAction ? 8000 : 4000,
    tone: severity === 'error' ? 'danger' : severity,
    variant: celebrate ? 'solid' : 'outline',
  }), [t, toasts])
  const value = useMemo(() => ({ choose, confirm, notify }), [choose, confirm, notify])

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <Dialog width="xs" onOpenChange={() => settle('cancel')} open={pending !== null}>
        <DialogTitle>{pending?.title}</DialogTitle>
        {pending?.message ? <DialogBody><Body as="div" tone="muted"><ConfirmMessage cancel={() => settle('cancel')} message={pending.message} /></Body></DialogBody> : null}
        <DialogActions>
          <Button autoFocus onClick={() => settle('cancel')}>{pending?.cancelLabel ?? t('common.feedback.cancel')}</Button>
          {/* The alternative gives something up, so it reads as a warning beside the main action. */}
          {pending?.alternativeLabel ? <Button tone="danger" onClick={() => settle('alternative')}>{pending.alternativeLabel}</Button> : null}
          <Button variant="solid" tone={pending?.destructive ? 'danger' : undefined} onClick={() => settle('confirm')}>{pending?.confirmLabel}</Button>
        </DialogActions>
      </Dialog>
      <ToastViewport label={t('common.ui.notifications')} />
    </FeedbackContext.Provider>
  )
}

/** The confirmation's text; a function message gets the dialog's cancel. */
function ConfirmMessage({ cancel, message }: { cancel: () => void; message: ConfirmOptions['message'] }) {
  return typeof message === 'function' ? message(cancel) : message
}

/** The check of a milestone notice pops in while a ring spreads from it; still when the system asks for less motion. */
function CelebrationMark() {
  return <span className={styles.celebration}><CheckCircleRoundedIcon /></span>
}
