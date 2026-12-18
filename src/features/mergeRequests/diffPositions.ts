import { scrollController } from '../../ui/scrollController'

export function anchorLine(id: string) {
  return Number(id.slice(id.lastIndexOf(':') + 1))
}

export function registerMarkdownBlocks(host: HTMLElement, nodes: NodeListOf<HTMLElement>) {
  const controller = scrollController(host)
  const cleanups = Array.from(nodes, (node, index) => {
    const line = node.dataset.sourceStart ?? node.dataset.fileAnchor
    return controller.register('block:' + index + ':' + (node.dataset.sourceEnd ?? line) + ':' + line, node)
  })
  return () => cleanups.forEach(remove => remove())
}

/** Prefer the first visible child of a long list or table to the enclosing block. */
export function firstVisibleFileLine(host: HTMLElement) {
  const controller = scrollController(host)
  const row = controller.save('top', id => id.startsWith('change:') || (id.startsWith('line:') && /:new:\d+$/.test(id)))
  if (row) return { line: anchorLine(row.id), top: row.offset, anchor: row }
  const block = controller.edgeItem('top', id => id.startsWith('block:'), true)
  return block ? { line: anchorLine(block.id), top: block.offset } : null
}

/** A rendered change or the most specific Markdown block at the requested line. */
export function revealMarkdown(host: HTMLElement, kind: 'change' | 'block', line: number | null, offset?: number) {
  const controller = scrollController(host)
  let best: string | undefined
  let distance = Infinity
  let span = Infinity
  for (const [id] of controller.entries()) {
    if (!id.startsWith(kind + ':')) continue
    const start = anchorLine(id)
    const end = kind === 'block' ? Number(id.split(':')[2]) : start
    const gap = line === null ? -start : Math.max(start - line, line - end, 0)
    if (gap < distance || (gap === distance && end - start < span)) {
      best = id
      distance = gap
      span = end - start
    }
  }
  if (!best) return
  controller.reveal(best, offset === undefined ? { align: 'center' } : { offset })
}
