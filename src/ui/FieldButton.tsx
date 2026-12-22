import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import styles from './FieldButton.module.css'

/*
 * A button that looks like an empty input and opens the real editor in its place (docs/base-ui-target-api.md,
 * FieldButton): Base UI's Button. It is as wide as its container.
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'children' | 'color' | 'style' | 'type'>

export interface FieldButtonProps extends NativeProps {
  /** The icon before the text. */
  icon?: ReactNode
  children: ReactNode
}

export function FieldButton({ icon, className, children, ...props }: FieldButtonProps) {
  return (
    <BaseButton className={className ? `${styles.root} ${className}` : styles.root} type="button" {...props}>
      {icon ? <span className={styles.icon}>{icon}</span> : null}
      <span className={styles.text}>{children}</span>
    </BaseButton>
  )
}
