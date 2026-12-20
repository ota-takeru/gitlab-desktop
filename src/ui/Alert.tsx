import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'
import { useT } from '../i18n/useT'
import styles from './Alert.module.css'
import { CloseIcon, toneIcons } from './feedbackIcons'
import { IconButton } from './IconButton'
import { Surface } from './Surface'

/* A message about the state of a screen or an action (docs/base-ui-target-api.md, Alert). */

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'children' | 'color' | 'role' | 'style'>

export type AlertTone = 'info' | 'success' | 'warning' | 'danger'

export interface AlertProps extends NativeProps {
  tone: AlertTone
  /** Shown at the end, such as a retry button. */
  action?: ReactNode
  /** Adds a close button, named from the app's messages. */
  onClose?: () => void
  /** Replaces the tone's icon. */
  icon?: ReactElement
  /** How a screen reader announces it: assertive (role="alert", the default) or polite (role="status"). */
  live?: 'assertive' | 'polite'
  children: ReactNode
}

export function Alert({ live, ...props }: AlertProps) {
  return <Notice radius="sm" role={live === 'polite' ? 'status' : 'alert'} {...props} />
}

/** A full-width alert with square corners. */
export function Banner({ live, ...props }: AlertProps) {
  return <Notice role={live === 'polite' ? 'status' : 'alert'} {...props} />
}

type NoticeProps = Omit<AlertProps, 'live'> & {
  radius?: 'sm'
  role?: ComponentPropsWithRef<'div'>['role']
}

/** Toast.Root supplies the semantics and ref when it renders this surface. */
export function Notice({ tone, action, onClose, icon, className, children, ...props }: NoticeProps) {
  const t = useT()
  const ToneIcon = toneIcons[tone]
  const end = action ?? (onClose ? <IconButton label={t('common.ui.close')} onClick={onClose} tooltip><CloseIcon /></IconButton> : null)
  return (
    <Surface className={[styles.alert, className].filter(Boolean).join(' ')} data-tone={tone} {...props}>
      <div className={styles.icon}>{icon ?? <ToneIcon />}</div>
      <div className={styles.message}>{children}</div>
      {end === null ? null : <div className={styles.action}>{end}</div>}
    </Surface>
  )
}
