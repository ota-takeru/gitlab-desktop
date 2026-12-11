import ButtonBase from '@mui/material/ButtonBase'
import type { ComponentPropsWithRef, ReactNode } from 'react'

/*
 * A pressable area with no look of its own (docs/base-ui-target-api.md, Pressable). Its caller gives the area's
 * look through className. For now it is MUI's ButtonBase inside (D4 of docs/base-ui-migration.md).
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'color' | 'style'>

export interface PressableProps extends NativeProps {
  children: ReactNode
}

export function Pressable({ children, type = 'button', ...props }: PressableProps) {
  return <ButtonBase type={type} {...props}>{children}</ButtonBase>
}
