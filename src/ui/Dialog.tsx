import { isComposing } from '../lib/eventTargets'
import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { type ReactNode, type RefObject, useRef } from 'react'

import { frame } from './lines'
import styles from './Dialog.module.css'
import { popupFocus, useOpener } from './overlayPlace'

/*
 * A modal dialog and its parts (docs/base-ui-target-api.md, Dialog): Base UI's Dialog.
 */

export interface DialogProps {
  open: boolean
  /** Return here if the original trigger was removed. */
  fallbackFocus?: RefObject<HTMLElement | null>
  /** Called with `false` when the user dismisses the dialog with Escape or a press outside it. Without it the dialog cannot be dismissed. */
  onOpenChange?: (open: boolean) => void
  /** The most it grows to: `sm` (600 px) by default, or `xs` (444 px); `fit` is as wide as its content, up to `sm`. Otherwise full width. */
  width?: 'sm' | 'xs' | 'fit'
  /** `false` while the dialog must not be dismissed, such as while it saves. */
  dismissible?: boolean
  /** Only for a dialog whose heading is inside its content: the heading's id. A DialogTitle names the dialog by itself. */
  'aria-labelledby'?: string
  children: ReactNode
}

// Base UI's Dialog names the dialog by its DialogTitle; aria-labelledby, when given, takes its place. A prop given
// as undefined would still replace Base UI's own, so it is left out instead.
export function Dialog({ open, fallbackFocus, onOpenChange, width = 'sm', dismissible = true, 'aria-labelledby': labelledBy, children }: DialogProps) {
  const popupRef = useRef<HTMLDivElement>(null)
  const canDismiss = onOpenChange !== undefined && dismissible
  const opener = useOpener(open, fallbackFocus)
  return (
    <BaseDialog.Root disablePointerDismissal={!canDismiss} onOpenChange={(next, details) => {
      if (details.event instanceof KeyboardEvent && isComposing(details.event)) { details.cancel(); return }
      if (!next && canDismiss) onOpenChange(false)
    }} open={open}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={styles.backdrop} />
        <BaseDialog.Viewport className={styles.viewport}>
          <BaseDialog.Popup className={`${styles.popup} ${styles[width]} ${frame()}`} finalFocus={opener} initialFocus={() => popupFocus(popupRef.current)} ref={popupRef} {...(labelledBy ? { 'aria-labelledby': labelledBy } : null)}>
            {children}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}

export function DialogTitle({ children }: { children: ReactNode }) {
  return <BaseDialog.Title className={styles.title}>{children}</BaseDialog.Title>
}

export function DialogBody({ dividers, children }: { dividers?: boolean; children: ReactNode }) {
  return <div className={dividers ? `${styles.body} ${styles.dividers}` : styles.body}>{children}</div>
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>
}
