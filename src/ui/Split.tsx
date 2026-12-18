import type { ReactNode } from 'react'
import { columnStyle } from './columnStyle'
import { ResizeHandle, type ColumnWidth } from './ResizeHandle'
import styles from './Split.module.css'

type Column = ColumnWidth & { content: ReactNode; className?: string }

function SideColumn({ side, column }: { side: 'start' | 'end'; column: Column }) {
  const { content, className, ...options } = column
  const width = Math.max(column.min, Math.min(column.width, column.max))
  return <div className={[styles.column, className].filter(Boolean).join(' ')} style={columnStyle(width)}>
    {content}
    <ResizeHandle {...options} side={side} width={width} />
  </div>
}

/** Keep all content accessible by stacking the columns in narrow panes. */
export function Split({ start, children, end, className, responsive }: { start: Column; children: ReactNode; end?: Column; responsive?: 'stack' | 'custom'; className?: string }) {
  return <div className={[styles.container, className].filter(Boolean).join(' ')}>
    <div className={styles.split} data-custom={responsive === 'custom' ? true : undefined} data-three={end ? true : undefined}>
      <SideColumn side="start" column={start} />
      <div className={styles.main}>{children}</div>
      {end && <SideColumn side="end" column={end} />}
    </div>
  </div>
}
