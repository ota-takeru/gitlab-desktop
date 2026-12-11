// The shared part of the generated icons in this folder (D7 of docs/base-ui-migration.md): a 24×24 SVG glyph drawn in the
// current colour, 1em square. It keeps the props the app used of MUI's SvgIcon (fontSize, color) and, outside production
// builds, its data-testid (`<Name>Icon`). The look is in src/ui/icon.module.css.
import { createElement, memo, type ReactNode, type Ref, type SVGProps } from 'react'

import styles from '../icon.module.css'

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'color' | 'fontSize' | 'ref'> {
  /** 'medium' is 24px and 'small' 20px; 'inherit' takes the surrounding font size. */
  fontSize?: 'inherit' | 'small' | 'medium'
  /** A colour of the palette; 'inherit' (the default) keeps the current colour. */
  color?: 'inherit' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info' | 'disabled'
  ref?: Ref<SVGSVGElement>
}

export function createIcon(path: ReactNode, name: string) {
  function Icon({ fontSize = 'medium', color = 'inherit', className, ...props }: IconProps) {
    const classes = [styles.icon, styles[fontSize], color === 'inherit' ? undefined : styles[color], className].filter(Boolean).join(' ')
    return createElement('svg', {
      'aria-hidden': true,
      'data-testid': import.meta.env.PROD ? undefined : `${name}Icon`,
      focusable: 'false',
      viewBox: '0 0 24 24',
      ...props,
      className: classes,
    }, path)
  }
  Icon.displayName = `${name}Icon`
  return memo(Icon)
}
