// Generated glyphs inherit the colour and size of their slot.
import { createElement, memo, type ReactNode, type Ref, type SVGProps } from 'react'

import styles from '../icon.module.css'

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'color' | 'fontSize' | 'ref'> {
  ref?: Ref<SVGSVGElement>
}

export function createIcon(path: ReactNode, name: string) {
  function Icon({ className, ...props }: IconProps) {
    return createElement('svg', {
      'aria-hidden': true,
      'data-testid': import.meta.env.PROD ? undefined : `${name}Icon`,
      focusable: 'false',
      viewBox: '0 0 24 24',
      ...props,
      className: className ? `${styles.icon} ${className}` : styles.icon,
    }, path)
  }
  Icon.displayName = `${name}Icon`
  return memo(Icon)
}
