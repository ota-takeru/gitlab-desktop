import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'
import { useT } from '../i18n/useT'
import styles from './Alert.module.css'
import { CloseIcon, toneIcons } from './feedbackIcons'
import { IconButton } from './IconButton'

/* A message about the state of a screen or an action (docs/base-ui-target-api.md, Alert). */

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

export function Alert({ tone, action, onClose, icon, live, banner, className, children, ...props }: AlertProps) {
  return (
    <div className={[styles.alert, banner && styles.banner, className].filter(Boolean).join(' ')} data-tone={tone} role={live === 'polite' ? 'status' : 'alert'} {...props}>
      <AlertParts action={action} icon={icon} message={<div className={styles.message}>{children}</div>} onClose={onClose} tone={tone} />
    </div>
  )
}

interface AlertPartsProps extends Pick<AlertProps, 'tone' | 'action' | 'onClose' | 'icon'> {
  /** The message, already in an element with the message class. */
  message: ReactElement
}

/** The icon, the message and the action or close button, inside an alert or a toast (Toast.tsx). */
export function AlertParts({ tone, action, onClose, icon, message }: AlertPartsProps) {
  const t = useT()
  const ToneIcon = toneIcons[tone]
  const end = action ?? (onClose ? <IconButton label={t('common.ui.close')} onClick={onClose} title={t('common.ui.close')}><CloseIcon /></IconButton> : null)
  return (
    <>
      {icon === false ? null : <div className={styles.icon}>{icon ?? <ToneIcon fontSize="inherit" />}</div>}
      {message}
      {end === null ? null : <div className={styles.action}>{end}</div>}
    </>
  )
}
