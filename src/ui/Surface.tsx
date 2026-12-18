import { createElement, type ComponentPropsWithRef, type ElementType, type HTMLAttributes, type ReactNode } from 'react'
import { frame, hairline, panelFrame, type LineTone, type Side } from './lines'
import styles from './Surface.module.css'

type Finish = {
  level?: 'canvas' | 'surface' | 'raised'
  radius?: 'sm' | 'md'
  padding?: 4 | 8 | 12 | 16 | 24 | 32
  outline?: 'panel' | 'inset'
  divider?: Side | readonly Side[]
  lineTone?: LineTone
  lineWidth?: 1 | 3
  positioned?: boolean
  className?: string
}

/** Draw on the existing element so its semantics, ref and layout stay intact. */
export function Surface<T extends ElementType = 'div'>({
  renderAs, level, radius, padding, outline, divider, lineTone, lineWidth, positioned, className, ...props
}: Finish & { renderAs?: T } & Omit<ComponentPropsWithRef<T>, keyof Finish | 'renderAs'>) {
  const options = { tone: lineTone, width: lineWidth, position: !positioned }
  const line = outline === 'panel' ? panelFrame(options)
    : outline === 'inset' ? frame(options)
    : divider ? hairline(divider, options) : undefined
  const names = [level && styles[level], radius && styles[radius], padding && styles['pad' + padding], line, className]
  return createElement(renderAs ?? 'div', { ...props, className: names.filter(Boolean).join(' ') })
}

export function Stack({ gap, divided, className, ...props }: HTMLAttributes<HTMLDivElement> & {
  gap?: Finish['padding']
  divided?: boolean
}) {
  const names = [styles.stack, gap && styles['gap' + gap], divided && styles.divided, className]
  return <div {...props} className={names.filter(Boolean).join(' ')} />
}

export function Divider({ vertical, className }: { vertical?: boolean; className?: string }) {
  return <div role="separator" aria-orientation={vertical ? 'vertical' : 'horizontal'}
    className={[vertical ? styles.vertical : styles.horizontal, className].filter(Boolean).join(' ')} />
}

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className={styles.hidden}>{children}</span>
}
