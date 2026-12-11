import MuiDialog from '@mui/material/Dialog'
import MuiDialogActions from '@mui/material/DialogActions'
import MuiDialogContent from '@mui/material/DialogContent'
import MuiDialogTitle from '@mui/material/DialogTitle'
import type { ReactNode } from 'react'

/*
 * A modal dialog and its parts (docs/base-ui-target-api.md, Dialog). For now it is MUI's Dialog inside (D4 of
 * docs/base-ui-migration.md): s2-overlays-calls changes the call sites, s2-overlays-internals the inside.
 */

export interface DialogProps {
  open: boolean
  /** Called with `false` when the user dismisses the dialog with Escape or a press outside it. Without it the dialog cannot be dismissed. */
  onOpenChange?: (open: boolean) => void
  /** The most it grows to: `sm` (600 px) by default, or `xs` (444 px); `fit` is as wide as its content, up to `sm`. Otherwise full width. */
  size?: 'sm' | 'xs' | 'fit'
  /** `false` while the dialog must not be dismissed, such as while it saves. */
  dismissible?: boolean
  /** Only for a dialog whose heading is inside its content: the heading's id. A DialogTitle names the dialog by itself. */
  'aria-labelledby'?: string
  children: ReactNode
}

// Without aria-labelledby, MUI's Dialog gives its DialogTitle an id and names the dialog by it.
export function Dialog({ open, onOpenChange, size = 'sm', dismissible = true, 'aria-labelledby': labelledBy, children }: DialogProps) {
  return (
    <MuiDialog aria-labelledby={labelledBy} fullWidth={size !== 'fit'} maxWidth={size === 'fit' ? 'sm' : size} onClose={onOpenChange && dismissible ? () => onOpenChange(false) : undefined} open={open}>
      {children}
    </MuiDialog>
  )
}

export function DialogTitle({ children }: { children: ReactNode }) {
  return <MuiDialogTitle>{children}</MuiDialogTitle>
}

export function DialogBody({ dividers, children }: { dividers?: boolean; children: ReactNode }) {
  return <MuiDialogContent dividers={dividers}>{children}</MuiDialogContent>
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <MuiDialogActions>{children}</MuiDialogActions>
}
