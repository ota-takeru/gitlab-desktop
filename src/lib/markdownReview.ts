/**
 * The changes of a Markdown file shown in the whole rendered file. The new version is read as a row of its smallest
 * blocks (headings, paragraphs, list items), and those a change touches are taken out of the text around them into
 * one band per change; the blocks a change took away come from the rendered old version, in a band of their own before
 * them. A band holds everything up to the next unchanged block, whatever the blocks in it are. A table and a code
 * block stay in one piece: when only a part of one changed, its changed rows or lines are marked in it.
 * A block that changed in part is shown whole and in both versions, so that the two can be compared.
 */
import type { Code, Nodes, Root } from 'mdast'

/** Lines of one version of a file, both ends included. */
export interface LineRange {
  firstLine: number
  lastLine: number
}

/** One change of a file: the lines it takes away and the lines it puts there. */
export interface ReviewChange {
  old: LineRange | null
  new: LineRange | null
  /** The line of each version the change starts at, also of a version that has none of its lines. */
  oldLine: number
  newLine: number
  /** Only blank lines differ, which leaves nothing to show in rendered Markdown. */
  blank: boolean
}

export interface MarkdownReview {
  changes: readonly ReviewChange[]
  /** The file before the changes, which the removed blocks are taken from. */
  oldBody: string
}

/** A file without changes to show is given a review too, for the lines its blocks are on. */
export const hasChanges = (review: MarkdownReview) => review.changes.some((change) => !change.blank)

export type ChangeKind = 'add' | 'remove'

/** One band, as `changeBand` reads it back from the rendered node. */
export interface ChangeBand extends LineRange {
  kind: ChangeKind
  /** The line of the new file it is shown before, for removed blocks. */
  anchorLine?: number
}

/** Minimal HAST structure used by the rehype plugin. It runs after the written HTML is filtered and introduces none
 * itself; both versions went through that filter. */
export interface ReviewNode {
  type: string
  tagName?: string
  value?: string
  children?: ReviewNode[]
  properties?: Record<string, unknown>
  position?: { start?: { line: number }; end?: { line: number } }
}

const element = (tagName: string, properties: Record<string, unknown>, children: ReviewNode[]): ReviewNode => ({ type: 'element', tagName, properties, children })

export function changeBand(node: { properties?: Record<string, unknown> } | undefined): ChangeBand | null {
  const kind = node?.properties?.['data-change']
  if (kind !== 'add' && kind !== 'remove') return null
  const anchor = node?.properties?.['data-file-anchor']
  return { kind, firstLine: Number(node?.properties?.['data-first-line']), lastLine: Number(node?.properties?.['data-last-line']), ...(anchor === undefined ? {} : { anchorLine: Number(anchor) }) }
}

/** The lines of the two blocks above one with its blame beside it, the nearest first; see `rehypeReview`. */
export function blameAbove(node: { properties?: Record<string, unknown> } | undefined): number[] {
  return String(node?.properties?.['data-review-blame-above'] ?? '').split(' ').filter(Boolean).map(Number)
}

/** The lines of one version that the changes touch. */
export function touchedLines(changes: readonly ReviewChange[], side: 'old' | 'new'): Set<number> {
  const lines = new Set<number>()
  for (const change of changes) {
    const range = change.blank ? null : change[side]
    if (range) for (let line = range.firstLine; line <= range.lastLine; line += 1) lines.add(line)
  }
  return lines
}
type TouchedLines = ReadonlySet<number>

/** A row of a table or a line of a code block. */
interface Unit extends LineRange {
  changed: boolean
  /** The row and what holds it. */
  row?: { node: ReviewNode; parent: ReviewNode }
  /** The line of code. */
  text?: string
}

/** The smallest piece the file is divided into. */
interface Leaf extends LineRange {
  index: number
  /** One block, or the text that starts a list item before a nested list. */
  nodes: ReviewNode[]
  changed: boolean
  units: Unit[]
  /** Footnotes are shown after the text, not where they are written. */
  footnote: boolean
  /** Rows or lines of the old version to show in it, each before a line of the new file. */
  removed: { unit: Unit; before: number }[]
}

/** A block that can be shown in pieces, such as a list, with the leaves it holds. */
interface Branch {
  node: ReviewNode
  parts: Part[]
  first: number
  last: number
}
type Part = Leaf | Branch

const BRANCHES = new Set(['blockquote', 'details', 'div', 'dl', 'figure', 'li', 'ol', 'section', 'ul'])
const BLOCKS = new Set([...BRANCHES, 'dd', 'dt', 'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'p', 'pre', 'summary', 'table'])
/** Code blocks shown as something else, whose lines are not on screen. */
const DRAWN_CODE = ['math', 'mermaid']

const isBlock = (node: ReviewNode) => node.type === 'element' && BLOCKS.has(node.tagName ?? '')
const isWritten = (node: ReviewNode) => node.type !== 'text' || Boolean(node.value?.trim())

/** The lines `nodes` were written on; null for generated ones, such as the table of contents. */
function linesOf(nodes: readonly ReviewNode[]): LineRange | null {
  let range: LineRange | null = null
  for (const node of nodes) {
    const from = node.position?.start?.line
    const to = node.position?.end?.line ?? from
    const own = from !== undefined && to !== undefined ? { firstLine: from, lastLine: to } : linesOf(node.children ?? [])
    if (own) range = range ? { firstLine: Math.min(range.firstLine, own.firstLine), lastLine: Math.max(range.lastLine, own.lastLine) } : own
  }
  return range
}

function tableRows(table: ReviewNode, touched: TouchedLines): Unit[] {
  const units: Unit[] = []
  const visit = (parent: ReviewNode) => {
    for (const node of parent.children ?? []) {
      if (node.tagName !== 'tr') { visit(node); continue }
      const lines = linesOf([node])
      if (lines) units.push({ ...lines, changed: false, row: { node, parent } })
    }
  }
  visit(table)
  // In Markdown, the row under the header sets how the columns are aligned, so it counts as the header's.
  const written = linesOf([table])
  if (written && units[0]?.row?.parent.tagName === 'thead' && units[0].firstLine === written.firstLine) units[0].lastLine = Math.max(units[0].lastLine, (units[1]?.firstLine ?? written.lastLine + 1) - 1)
  for (const unit of units) for (let line = unit.firstLine; line <= unit.lastLine; line += 1) if (touched.has(line)) unit.changed = true
  return units
}

function codeLines(pre: ReviewNode, lines: LineRange, touched: TouchedLines): Unit[] {
  const code = pre.children?.length === 1 ? pre.children[0] : undefined
  const written = code?.tagName === 'code' && code.children?.length === 1 ? code.children[0].value : undefined
  const classes = code?.properties?.className
  if (!written || (Array.isArray(classes) && DRAWN_CODE.some((language) => classes.includes(`language-${language}`)))) return []
  const texts = written.replace(/\n$/u, '').split('\n')
  // One written line more than the code has is the fence that opens it.
  const first = lines.firstLine + (lines.lastLine - lines.firstLine + 1 > texts.length ? 1 : 0)
  return texts.map((text, index) => ({ changed: touched.has(first + index), firstLine: first + index, lastLine: first + index, text }))
}

function readLeaves(root: ReviewNode, touched: TouchedLines): { leaves: Leaf[]; parts: Part[] } {
  const leaves: Leaf[] = []
  const addLeaf = (nodes: ReviewNode[], footnote: boolean): Leaf => {
    const lines = linesOf(nodes)
    const near = leaves[leaves.length - 1]?.lastLine ?? 0
    const [node] = nodes
    const units = !lines ? [] : node.tagName === 'table' ? tableRows(node, touched) : node.tagName === 'pre' ? codeLines(node, lines, touched) : []
    let changed = units.length > 0 && units.every((unit) => unit.changed)
    if (lines && !units.length) {
      for (let line = lines.firstLine; line <= lines.lastLine && !changed; line += 1) changed = touched.has(line)
    }
    const leaf = { changed, footnote, index: leaves.length, nodes, removed: [], units, ...(lines ?? { firstLine: near, lastLine: near }) }
    leaves.push(leaf)
    return leaf
  }
  const read = (nodes: readonly ReviewNode[], footnote: boolean): Part[] => {
    const parts: Part[] = []
    let inline: ReviewNode[] = []
    const endInline = () => {
      if (inline.some(isWritten)) parts.push(addLeaf(inline, footnote))
      inline = []
    }
    for (const node of nodes) {
      if (!isBlock(node)) { inline.push(node); continue }
      endInline()
      if (!BRANCHES.has(node.tagName ?? '') || !node.children?.some(isBlock)) { parts.push(addLeaf([node], footnote)); continue }
      const first = leaves.length
      const own = read(node.children, footnote || node.properties?.dataFootnotes !== undefined)
      parts.push({ first, last: leaves.length - 1, node, parts: own })
    }
    endInline()
    return parts
  }
  return { parts: read(root.children ?? [], false), leaves }
}

/** The blocks of the leaves `first` to `last`, inside the same lists and quotes as in the file. */
function cut(parts: readonly Part[], leaves: readonly Leaf[], first: number, last: number): ReviewNode[] {
  return parts.flatMap((part) => {
    if ('nodes' in part) return part.index >= first && part.index <= last ? part.nodes : []
    if (part.last < first || part.first > last) return []
    if (part.first >= first && part.last <= last) return [part.node]
    const properties = { ...part.node.properties }
    const continued = part.first < first
    let tagName = part.node.tagName
    if (continued) {
      // It began in an earlier piece: a list goes on counting, and an item or a `<details>` does not start again.
      if (tagName === 'li') properties['data-continued'] = ''
      if (tagName === 'details') tagName = 'div'
      if (tagName === 'ol') properties.start = Number(properties.start ?? 1) + part.parts.filter((item) => ('nodes' in item ? item.index : item.last) < first).length
    }
    if (properties['data-source-start'] !== undefined) {
      properties['data-source-start'] = String(leaves[Math.max(part.first, first)].firstLine)
      properties['data-source-end'] = String(leaves[Math.min(part.last, last)].lastLine)
    }
    return [{ ...part.node, children: cut(part.parts, leaves, first, last), properties, tagName }]
  })
}

/** The first and last touched line in the leaves `first` to `last`, or the lines they are on when only a gap is. */
function touchedRange(leaves: readonly Leaf[], first: number, last: number, touched: TouchedLines): LineRange {
  let firstLine = Infinity
  let lastLine = 0
  for (const leaf of leaves.slice(first, last + 1)) {
    for (let line = leaf.firstLine; line <= leaf.lastLine; line += 1) {
      if (!touched.has(line)) continue
      firstLine = Math.min(firstLine, line)
      lastLine = Math.max(lastLine, line)
    }
  }
  return lastLine ? { firstLine, lastLine } : { firstLine: leaves[first].firstLine, lastLine: leaves[last].lastLine }
}

/** Finds the place of a line of one version in the other: the same line there, or the start of the change it is in. */
function placeIn(changes: readonly ReviewChange[], other: 'old' | 'new', line: number): number {
  const [from, start, otherStart] = other === 'new' ? ['old', 'oldLine', 'newLine'] as const : ['new', 'newLine', 'oldLine'] as const
  let place = line
  for (const change of changes) {
    if (change[start] > line) break
    if (line <= (change[from]?.lastLine ?? 0)) return change[otherStart]
    place += lengthOf(change[other]) - lengthOf(change[from])
  }
  return place
}
const lengthOf = (range: LineRange | null) => range ? range.lastLine - range.firstLine + 1 : 0

/** Marks the blocks that hold unchanged lines of a changed block of the other version. */
function changeBothVersions(changes: readonly ReviewChange[], versions: Record<'old' | 'new', { leaves: Leaf[]; touched: TouchedLines }>) {
  const holders = { new: new Map<number, Leaf>(), old: new Map<number, Leaf>() }
  for (const side of ['old', 'new'] as const) {
    for (const leaf of versions[side].leaves) for (let line = leaf.firstLine; line <= leaf.lastLine; line += 1) holders[side].set(line, leaf)
  }
  const waiting = (['old', 'new'] as const).flatMap((side) => versions[side].leaves.filter((leaf) => leaf.changed).map((leaf) => ({ leaf, side })))
  for (const { leaf, side } of waiting) {
    // All rows or lines of a changed table or code block changed.
    if (leaf.units.length) continue
    const other = side === 'old' ? 'new' : 'old'
    for (let line = leaf.firstLine; line <= leaf.lastLine; line += 1) {
      const holder = versions[side].touched.has(line) ? undefined : holders[other].get(placeIn(changes, other, line))
      if (!holder || holder.changed) continue
      holder.changed = true
      waiting.push({ leaf: holder, side: other })
    }
  }
}

/** Gives every written element its lines, so that views can find and keep a place in the file. */
function labelLines(node: ReviewNode) {
  const from = node.position?.start?.line
  if (node.type === 'element' && from !== undefined) node.properties = { ...node.properties, 'data-source-start': String(from), 'data-source-end': String(node.position?.end?.line ?? from) }
  node.children?.forEach(labelLines)
}

/** An old block is no place to go to: the ids are those of the new text, and its addresses are read from the old version. */
function markOld(node: ReviewNode) {
  if (node.type === 'element') {
    const properties = { ...node.properties }
    delete properties.id
    node.properties = properties.href === undefined && properties.src === undefined ? properties : { ...properties, 'data-old-version': '' }
  }
  node.children?.forEach(markOld)
}
export const isOldVersion = (node: { properties?: Record<string, unknown> }) => node.properties?.['data-old-version'] !== undefined

const lineText = (first: number, last: number) => first === last ? String(first) : `${first}–${last}`

/** Marks the changed lines of a code block that is otherwise unchanged, with the removed ones where they were. */
function markCode(leaf: Leaf) {
  const runs: { kind: ChangeKind | null; units: Unit[] }[] = []
  const add = (kind: ChangeKind | null, unit: Unit) => {
    if (runs[runs.length - 1]?.kind === kind) runs[runs.length - 1].units.push(unit)
    else runs.push({ kind, units: [unit] })
  }
  let next = 0
  for (const unit of leaf.units) {
    for (; next < leaf.removed.length && leaf.removed[next].before <= unit.firstLine; next += 1) add('remove', leaf.removed[next].unit)
    add(unit.changed ? 'add' : null, unit)
  }
  for (; next < leaf.removed.length; next += 1) add('remove', leaf.removed[next].unit)
  leaf.nodes[0].children![0].children = runs.map(({ kind, units }) => {
    const text = { type: 'text', value: units.map((unit) => `${unit.text}\n`).join('') }
    return kind ? element(kind === 'add' ? 'ins' : 'del', { 'data-change': kind, 'data-change-lines': lineText(units[0].firstLine, units[units.length - 1].lastLine) }, [text]) : text
  })
}

/** Marks the changed rows of a table that is otherwise unchanged, with the removed ones where they were. */
function markRows(leaf: Leaf) {
  const mark = (unit: Unit, kind: ChangeKind) => {
    const { node } = unit.row!
    node.properties = { ...node.properties, 'data-change': kind, 'data-change-lines': lineText(unit.firstLine, unit.lastLine) }
    return node
  }
  for (const unit of leaf.units) if (unit.changed) mark(unit, 'add')
  let last = leaf.units[leaf.units.length - 1].row!
  for (const { unit, before } of leaf.removed) {
    const next = leaf.units.find((item) => item.firstLine >= before)?.row
    const { node, parent } = next ?? last
    const row = mark(unit, 'remove')
    parent.children!.splice(parent.children!.indexOf(node) + (next ? 0 : 1), 0, row)
    if (!next) last = { node: row, parent }
  }
}

interface Segment { kind: ChangeKind | 'same'; first: number; last: number }

/**
 * Labels the blocks of the new version with their lines and, when there are changes, arranges it as described above.
 * `old` is the rendered old version, which is used up. With `showBlame`, each block of the new version gets a row for
 * the blame beside it, in the bands too, with the lines of the two blocks right above it.
 */
export function rehypeReview(review: MarkdownReview, old: ReviewNode | null, showBlame = false) {
  return () => (root: ReviewNode) => {
    labelLines(root)
    let above: unknown[] = []
    const withBlame = (node: ReviewNode): ReviewNode => {
      const line = node.properties?.['data-source-start']
      if (!showBlame || line === undefined) return node
      const row = element('div', { 'data-review-blame-line': line, 'data-review-blame-above': above.join(' ') }, [node])
      above = [line, ...above.slice(0, 1)]
      return row
    }
    if (!hasChanges(review)) {
      root.children = root.children?.map(withBlame)
      return
    }
    const added = touchedLines(review.changes, 'new')
    const removed = touchedLines(review.changes, 'old')
    if (old) markOld(old)
    const after = readLeaves(root, added)
    const before = readLeaves(old ?? { type: 'root', children: [] }, removed)

    changeBothVersions(review.changes, { new: { leaves: after.leaves, touched: added }, old: { leaves: before.leaves, touched: removed } })

    // The rows and lines taken from a table or a code block that is still there go back into it.
    for (const leaf of before.leaves) {
      if (leaf.changed || !leaf.units.some((unit) => unit.changed)) continue
      const kept = placeIn(review.changes, 'new', leaf.units.find((unit) => !unit.changed)!.firstLine)
      const home = after.leaves.find((item) => item.units.length && item.nodes[0].tagName === leaf.nodes[0].tagName && item.firstLine <= kept && kept <= item.lastLine)
      if (home) home.removed.push(...leaf.units.filter((unit) => unit.changed).map((unit) => ({ before: placeIn(review.changes, 'new', unit.firstLine), unit })))
      else leaf.changed = true
    }
    for (const leaf of after.leaves) {
      if (leaf.changed || (!leaf.removed.length && !leaf.units.some((unit) => unit.changed))) continue
      if (leaf.nodes[0].tagName === 'table') markRows(leaf)
      else markCode(leaf)
    }

    // Each removed block goes before the block that is now in its place. Blocks that follow each other in the old
    // version stay together when nothing unchanged came between them.
    const removedBefore = new Map<number, Leaf[]>()
    let previous: { at: number; index: number } | null = null
    const textEnd = after.leaves.filter((leaf) => !leaf.footnote).length
    for (const leaf of before.leaves) {
      if (!leaf.changed) continue
      const line = placeIn(review.changes, 'new', leaf.firstLine)
      const found = after.leaves.findIndex((item) => item.footnote === leaf.footnote && item.lastLine >= line)
      let at = found >= 0 ? found : leaf.footnote ? after.leaves.length : textEnd
      if (previous && previous.index === leaf.index - 1 && at > previous.at && after.leaves.slice(previous.at, at).every((item) => item.changed)) at = previous.at
      removedBefore.set(at, [...(removedBefore.get(at) ?? []), leaf])
      previous = { at, index: leaf.index }
    }

    const segments: Segment[] = []
    const add = (kind: Segment['kind'], index: number) => {
      const last = segments[segments.length - 1]
      if (last?.kind === kind && last.last === index - 1) last.last = index
      else segments.push({ first: index, kind, last: index })
    }
    for (let index = 0; index <= after.leaves.length; index += 1) {
      for (const leaf of removedBefore.get(index) ?? []) add('remove', leaf.index)
      if (index < after.leaves.length) add(after.leaves[index].changed ? 'add' : 'same', index)
    }
    root.children = segments.flatMap(({ first, kind, last }) => {
      const version = kind === 'remove' ? before : after
      const blocks = cut(version.parts, version.leaves, first, last)
      if (kind === 'same') return blocks.map(withBlame)
      const { firstLine, lastLine } = touchedRange(version.leaves, first, last, kind === 'remove' ? removed : added)
      // Removed blocks have a blame of their own, so the block below them starts anew. So does an added one.
      above = []
      return [element('div', {
        'data-change': kind, 'data-first-line': String(firstLine), 'data-last-line': String(lastLine),
        ...(kind === 'remove' ? { 'data-file-anchor': String(placeIn(review.changes, 'new', version.leaves[first].firstLine)) } : {}),
      }, kind === 'add' ? blocks.map(withBlame) : blocks)]
    })
  }
}

const COMMENT = /^\s*<!--[\s\S]*-->\s*$/u

/**
 * Shows the source of changed lines that draw nothing, such as the address of a link, a comment or the language of a
 * code block, so that no change goes unseen. `isTouched` tells the changed lines of `body`.
 */
export function remarkHiddenSource(isTouched: (line: number) => boolean, body: string) {
  return () => (tree: Root) => {
    const lines = body.split('\n')
    const referenced = new Set<string>()
    const collect = (node: Nodes) => {
      if (node.type === 'footnoteReference') referenced.add(node.identifier)
      if ('children' in node) node.children.forEach(collect)
    }
    collect(tree)
    const isHidden = (node: Nodes) => node.type === 'definition' || (node.type === 'html' && COMMENT.test(node.value))
      || (node.type === 'footnoteDefinition' && !referenced.has(node.identifier))
    const visit = (parent: { children: Nodes[] }) => {
      let last: Code | null = null
      const showSource = (from: number, to: number): Code[] => {
        const value = lines.slice(from - 1, to).join('\n')
        // Those on lines right after each other are one piece of source.
        if (last?.position?.end.line === from - 1) {
          last.value += `\n${value}`
          last.position.end.line = to
          return []
        }
        last = { type: 'code', value, position: { start: { column: 1, line: from }, end: { column: 1, line: to } } }
        return [last]
      }
      parent.children = parent.children.flatMap((node): Nodes[] => {
        const from = node.position?.start.line
        const to = node.position?.end.line
        if (from === undefined || to === undefined) return [node]
        if (isHidden(node)) {
          for (let line = from; line <= to; line += 1) if (isTouched(line)) return [...showSource(from, to), node]
          return [node]
        }
        if (node.type === 'code') {
          const fenced = to - from >= node.value.split('\n').length && !DRAWN_CODE.includes(node.lang ?? '')
          // When the line after the fence changed too, the code itself shows the change.
          if (!fenced || !isTouched(from) || (node.value && isTouched(from + 1))) return [node]
          return node.value ? [...showSource(from, from), node] : showSource(from, from)
        }
        if (node.type === 'blockquote' || node.type === 'list' || node.type === 'listItem' || node.type === 'footnoteDefinition') visit(node)
        return [node]
      })
    }
    visit(tree)
  }
}
