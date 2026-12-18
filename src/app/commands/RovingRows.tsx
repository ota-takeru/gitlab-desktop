import { useCallback, useContext, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent } from 'react'
import { isComposing, isEditableTarget } from '../../lib/eventTargets'
import { ListOwner, Lists, Rows, move, type Row } from './rows'

type Props = HTMLAttributes<HTMLElement> & { as?: 'div' | 'ul'; order?: string[] }

export function RovingRows({ as: Root = 'ul', children, order, ...props }: Props) {
  const register = useContext(Lists)
  const owner = useContext(ListOwner)
  const [rows] = useState(() => new Set<Row>())
  const indices = useRef<Map<string, number> | undefined>(undefined)
  useLayoutEffect(() => { indices.current = order && new Map(order.map((id, index) => [id, index])) }, [order])
  const items = useCallback(() => {
    const shown = Array.from(rows)
    const index = indices.current
    if (index) shown.sort((a, b) => (index.get(a.id ?? '') ?? 0) - (index.get(b.id ?? '') ?? 0))
    return shown
  }, [rows])
  useLayoutEffect(() => owner ? register?.(items) : undefined, [owner, register, items])
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || isComposing(event) || event.altKey || event.ctrlKey || event.metaKey || isEditableTarget(event.target)) return
    if (move(items(), event.key)) event.preventDefault()
  }
  return <Rows value={rows}><Root {...props} onKeyDown={onKeyDown}>{children}</Root></Rows>
}
