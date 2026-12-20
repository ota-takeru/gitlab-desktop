import hidden from '../ui/visuallyHidden.module.css'

/**
 * What a reader sees in rendered Markdown, as text: the blocks, inline formats, links and line breaks,
 * without the attributes, wrappers and whitespace that do not change it. GitLab's HTML, the app's
 * rendered body and the rich editor are reduced to this form so that they can be compared.
 */

export interface VisualTreeOptions {
  /**
   * The rich editor shows text with `white-space: pre-wrap`: a newline inside a paragraph is a line break there, and
   * spaces at the start of a line or in a row all show; rendered HTML folds them into one space. Only spaces at the end
   * of a line do not show. Text marked `data-soft-line-break` folds as in rendered HTML.
   */
  preWrap?: boolean
  /**
   * The rich editor always puts a paragraph inside a list item or table cell. Unwrapping it on both sides
   * leaves tight and loose lists alike, a difference of spacing only.
   */
  unwrapItemParagraphs?: boolean
  /** The rich editor keeps an empty paragraph after a last block so that the caret can go below it; it is not part of the text. */
  dropTrailingEmptyParagraph?: boolean
  /** Links the app resolved against this instance, compared as the relative links GitLab leaves them. */
  instanceUrl?: string
}

const BLOCKS = new Set(['blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'li', 'ol', 'p', 'pre', 'table', 'td', 'th', 'tr', 'ul'])
const KEPT = new Set([...BLOCKS, 'a', 'br', 'code', 'del', 'em', 'img', 'strong'])
const RENAMED: Record<string, string> = { b: 'strong', i: 'em', s: 'del', strike: 'del' }

const INLINE_FORMATS = new Set(['del', 'em', 'strong'])

/** White space the editor folds as rendered HTML does: one space, or none at the start or end of a line. */
const FOLDED = String.fromCharCode(0)
/** U+FE0F, which asks for an emoji's colour form. */
const EMOJI_PRESENTATION = String.fromCharCode(0xfe0f)

type Piece = { kind: 'text'; text: string; marks?: string } | { kind: 'element'; name: string; label: string; children: Piece[] }

export function visualTree(root: Node, options: VisualTreeOptions = {}): string {
  const pieces = clean(collect(root, options, false), options, false)
  const last = pieces.at(-1)
  if (options.dropTrailingEmptyParagraph && last?.kind === 'element' && last.name === 'p' && !last.children.length) pieces.pop()
  return render(resolveFolded(runs(pieces, [], false)))
}

/**
 * Folded white space shows as one space, however many pieces it comes in: a run can cross the end of a format, and
 * the browser folds it across elements. The space shows where the run ends, outside the format, as in rendered HTML.
 */
function resolveFolded(pieces: Piece[]): Piece[] {
  const out: Piece[] = []
  for (const piece of pieces) {
    if (piece.kind === 'element') {
      out.push({ ...piece, children: resolveFolded(piece.children) })
      continue
    }
    const last = out.at(-1)
    if (piece.text.startsWith(FOLDED) && last?.kind === 'text' && last.text.endsWith(FOLDED)) {
      last.text = last.text.replace(new RegExp(`${FOLDED}+$`, 'u'), '')
      if (!last.text) out.pop()
    }
    out.push({ ...piece })
  }
  for (const piece of out) if (piece.kind === 'text') piece.text = piece.text.replace(new RegExp(`${FOLDED}+`, 'gu'), ' ')
  return out.filter((piece) => piece.kind === 'element' || piece.text)
}

/** Inline formats and links. */
const MARKS = new Set(['a', 'code', 'del', 'em', 'strong'])

/**
 * Inline formats become marks on the text they cover: `*a **b***` and `***b***`-like nestings in another order
 * look the same, and the editor keeps marks as a set, not a nesting.
 */
function runs(pieces: Piece[], marks: string[], inPre: boolean): Piece[] {
  const out: Piece[] = []
  for (const piece of pieces) {
    if (piece.kind === 'text') {
      const label = [...new Set(marks)].sort().join('+')
      const last = out.at(-1)
      if (last?.kind === 'text' && last.marks === label) last.text += piece.text
      else out.push({ kind: 'text', marks: label, text: piece.text })
      continue
    }
    if (!inPre && MARKS.has(piece.name)) {
      for (const inner of runs(piece.children, [...marks, piece.label], inPre)) {
        const last = out.at(-1)
        if (inner.kind === 'text' && last?.kind === 'text' && last.marks === inner.marks) last.text += inner.text
        else out.push(inner)
      }
      continue
    }
    out.push({ ...piece, children: runs(piece.children, piece.name === 'p' || BLOCKS.has(piece.name) ? [] : marks, inPre || piece.name === 'pre') })
  }
  return out
}

function collect(node: Node, options: VisualTreeOptions, inPre: boolean): Piece[] {
  const pieces: Piece[] = []
  node.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      // An emoji shows as an emoji with or without the selector that asks for it (GitLab's page draws its own).
      pieces.push({ kind: 'text', text: (child.textContent ?? '').replaceAll(EMOJI_PRESENTATION, '') })
      return
    }
    if (child.nodeType !== 1) return
    const element = child as Element
    const tag = element.tagName.toLowerCase()
    // The editor adds this so a code block's last, empty line shows: it ends that line as a newline would.
    if (inPre && element.classList.contains('ProseMirror-trailingBreak')) {
      pieces.push({ kind: 'text', text: '\n' })
      return
    }
    if (skipped(element, tag)) return
    // Typeset math is compared by its source, which GitLab's HTML holds for its page to typeset.
    const math = element.getAttribute('data-math-source')
    if (math !== null) {
      const code: Piece = { kind: 'element', name: 'code', label: 'code', children: [{ kind: 'text', text: math }] }
      pieces.push(element.getAttribute('data-math-display') === 'true' ? { kind: 'element', name: 'pre', label: 'pre', children: [code] } : code)
      return
    }
    if (element.hasAttribute('data-soft-line-break')) {
      pieces.push({ kind: 'text', text: FOLDED })
      return
    }
    if (tag === 'input' && element.getAttribute('type') === 'checkbox') {
      pieces.push({ kind: 'element', name: 'checkbox', label: element.hasAttribute('checked') || (element as HTMLInputElement).checked ? '[x]' : '[ ]', children: [] })
      return
    }
    const name = RENAMED[tag] ?? tag
    const nested = collect(element, options, inPre || name === 'pre')
    // GitLab highlights a code block one line per element, with no newline after the last line.
    if (inPre && element.classList.contains('line') && !element.nextSibling) nested.push({ kind: 'text', text: '\n' })
    if (!KEPT.has(name)) {
      pieces.push(...nested)
      return
    }
    pieces.push({ kind: 'element', name, label: label(element, name, options), children: nested })
  })
  return pieces
}

/** Parts that are there for GitLab's page or the app's controls, not for the text. */
function skipped(element: Element, tag: string): boolean {
  if (tag === 'copy-code' || tag === 'colgroup' || tag === 'style' || tag === 'script' || tag === 'button' || tag === 'svg') return true
  // GitLab's heading anchors, and the editor's hidden parts.
  if (tag === 'a' && element.classList.contains('anchor') && !element.textContent?.trim()) return true
  if (element.getAttribute('aria-hidden') === 'true' && !element.textContent?.trim()) return true
  // Text for screen readers only, such as the editor's label for a task checkbox.
  if (element.classList.contains(hidden.visuallyHidden)) return true
  if (/clip:\s*rect\(0/u.test(element.getAttribute('style') ?? '')) return true
  return element.classList.contains('ProseMirror-trailingBreak') || element.classList.contains('ProseMirror-separator')
}

function label(element: Element, name: string, options: VisualTreeOptions): string {
  if (name === 'a') {
    // Relative links are resolved against different bases (GitLab's page, the app's project), so only absolute ones are compared.
    const written = element.getAttribute('href') ?? ''
    const href = options.instanceUrl && written.startsWith(`${options.instanceUrl}/`) ? written.slice(options.instanceUrl.length) : written
    const scheme = /^(https?|mailto):/iu.exec(href)
    return scheme ? `a[${scheme[1].toLowerCase()}${safeDecode(href.slice(scheme[1].length))}]` : 'a'
  }
  if (name === 'img') return `img[${element.getAttribute('alt') ?? ''}]`
  if (name === 'ol') {
    const start = element.getAttribute('start')
    return start && start !== '1' ? `ol[${start}]` : 'ol'
  }
  if (name === 'td' || name === 'th') {
    const align = element.getAttribute('align') ?? /text-align:\s*(\w+)/u.exec(element.getAttribute('style') ?? '')?.[1]
    return align ? `${name}[${align}]` : name
  }
  return name
}

function clean(pieces: Piece[], options: VisualTreeOptions, inPre: boolean, parent = ''): Piece[] {
  const out: Piece[] = []
  for (const piece of pieces) {
    if (piece.kind === 'text') {
      const last = out.at(-1)
      if (last?.kind === 'text') last.text += piece.text
      else out.push({ ...piece })
      continue
    }
    let children = clean(piece.children, options, inPre || piece.name === 'pre', piece.name)
    // A format inside the same format looks as it does once.
    if (INLINE_FORMATS.has(piece.name)) children = mergeText(children.flatMap((child) => child.kind === 'element' && child.name === piece.name ? child.children : [child]))
    // One paragraph in an item (with a nested list after it, say) is the item's text; two or more are kept.
    const paragraphs = children.filter((child) => child.kind === 'element' && child.name === 'p')
    const at = paragraphs.length === 1 ? children.indexOf(paragraphs[0]) : -1
    // Only a task checkbox may come before it.
    if (options.unwrapItemParagraphs && (piece.name === 'li' || piece.name === 'td' || piece.name === 'th') && at >= 0 && children.slice(0, at).every((child) => child.kind === 'element' && child.name === 'checkbox')) {
      children = mergeText([...children.slice(0, at), ...(paragraphs[0] as { children: Piece[] }).children, ...children.slice(at + 1)])
    }
    out.push({ ...piece, children })
  }
  if (inPre) {
    // A code block's last newline ends its last line rather than adding one.
    const last = out.at(-1)
    if (last?.kind === 'text') last.text = last.text.replace(/\n$/u, '')
    return out
  }
  const folded: Piece[] = []
  for (const piece of out) {
    if (piece.kind !== 'text') {
      folded.push(piece)
      continue
    }
    if (!options.preWrap) {
      folded.push({ kind: 'text', text: piece.text.replace(/[ \t\n\r\f]+/gu, ' ') })
      continue
    }
    // Shown with pre-wrap, each newline breaks the line.
    piece.text.split('\n').forEach((line, index) => {
      if (index > 0) folded.push({ kind: 'element', name: 'br', label: 'br', children: [] })
      folded.push({ kind: 'text', text: line })
    })
  }
  return trimAroundBlocks(folded, BLOCKS.has(parent) || parent === '', !options.preWrap)
}

/** `%60` and a written backquote are the same link. */
function safeDecode(text: string): string {
  try {
    return decodeURI(text)
  } catch {
    return text
  }
}

function mergeText(pieces: Piece[]): Piece[] {
  const merged: Piece[] = []
  for (const piece of pieces) {
    const last = merged.at(-1)
    if (piece.kind === 'text' && last?.kind === 'text') merged[merged.length - 1] = { kind: 'text', text: last.text + piece.text }
    else merged.push(piece)
  }
  return merged
}

/** Spaces next to a block boundary or a line break do not show; with pre-wrap, only those before one. */
function trimAroundBlocks(pieces: Piece[], inBlock: boolean, trimStart: boolean): Piece[] {
  const isBoundary = (piece: Piece | undefined) => piece === undefined || (piece.kind === 'element' && (BLOCKS.has(piece.name) || piece.name === 'br' || piece.name === 'checkbox'))
  const result: Piece[] = []
  pieces.forEach((piece, index) => {
    if (piece.kind !== 'text') {
      result.push(piece)
      return
    }
    let text = piece.text
    const before = index === 0 ? (inBlock ? undefined : piece) : pieces[index - 1]
    const after = index === pieces.length - 1 ? (inBlock ? undefined : piece) : pieces[index + 1]
    if (isBoundary(before) && (index > 0 || inBlock)) text = trimStart ? text.replace(/^ +/u, '') : text.replace(new RegExp(`^${FOLDED}+`, 'u'), '')
    if (isBoundary(after) && (index < pieces.length - 1 || inBlock)) text = text.replace(new RegExp(`[ ${FOLDED}]+$`, 'u'), '')
    if (text) result.push({ kind: 'text', text })
  })
  return result
}

function render(pieces: Piece[]): string {
  return pieces.map((piece) => {
    if (piece.kind === 'text') return piece.marks ? `${piece.marks}${JSON.stringify(piece.text)}` : JSON.stringify(piece.text)
    return piece.children.length ? `${piece.label}(${render(piece.children)})` : piece.label
  }).join(' ')
}
