import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import styles from './Pressable.module.css'

/*
 * A pressable area with no look of its own (docs/base-ui-target-api.md, Pressable): Base UI's Button. Its caller gives
 * the area's look through className.
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'color' | 'style'>

export interface PressableProps extends NativeProps {
  /** Keeps the area in the tab order while disabled. */
  focusableWhenDisabled?: boolean
  children: ReactNode
}

export function Pressable({ children, type = 'button', className, ...props }: PressableProps) {
  return <BaseButton className={className ? `${styles.root} ${className}` : styles.root} type={type} {...props}>{children}</BaseButton>
}
