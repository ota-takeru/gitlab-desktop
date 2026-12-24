import type { SyntaxToken } from './syntaxHighlight'

export interface CodeNode { children?: CodeNode[]; properties?: Record<string, unknown>; tagName?: string; type?: string; value?: string }

/** A stretch of a code block: `change` is the element that marks changed lines. */
export interface CodePart { change?: CodeNode; text: string }

/** The language and the text of a code block that can be coloured, or null for any other block. */
export function codeBlock(pre: CodeNode | undefined): { language: string; parts: CodePart[] } | null {
  const code = pre?.children?.length === 1 ? pre.children[0] : undefined
  const classes = code?.tagName === 'code' ? code.properties?.className : undefined
  const language = Array.isArray(classes) ? classes.find((name): name is string => typeof name === 'string' && name.startsWith('language-'))?.slice('language-'.length) : undefined
  if (!language) return null
  const parts: CodePart[] = []
  for (const child of code!.children ?? []) {
    const text = child.type === 'text' ? child.value : child.children?.length === 1 ? child.children[0].value : undefined
    if (text === undefined) return null
    parts.push(child.type === 'text' ? { text } : { change: child, text })
  }
  return { language, parts }
}

/** The tokens of recent code blocks, most recently used last, so a comment shown again has its colours at once. */
const finished = new Map<string, SyntaxToken[][]>()
const MAX_CHARACTERS = 1_000_000
/** Each token is an element on the page, so a longer block stays plain. */
const MAX_BLOCK_CHARACTERS = 50_000
let kept = 0
/** Goes up at each clearing, so a block that was being coloured then is not kept afterwards. */
let clearings = 0

/** Empties the kept code: on logout, on account replacement and when memory runs short. */
export function clearCodeBlockTokens() {
  finished.clear()
  kept = 0
  clearings += 1
}

const keyOf = (language: string, runs: readonly string[]) => [language, ...runs].join('\0')

/** What `codeBlockTokens` gave for the same code before, or null. */
export function finishedCodeBlockTokens(language: string, runs: readonly string[]): SyntaxToken[][] | null {
  const key = keyOf(language, runs)
  const tokens = finished.get(key)
  if (!tokens) return null
  finished.delete(key)
  finished.set(key, tokens)
  return tokens
}

/**
 * The tokens of each text of a code block, in the language its fence names; null where nothing can be coloured. The
 * highlighter is large and loads with the first block.
 */
export async function codeBlockTokens(language: string, runs: readonly string[]): Promise<SyntaxToken[][] | null> {
  const characters = runs.reduce((total, run) => total + run.length, 0)
  if (!characters || characters > MAX_BLOCK_CHARACTERS) return null
  const started = clearings
  const [{ highlightOffThread }, { languageForPath }] = await Promise.all([import('./highlightOffThread'), import('./syntaxHighlight')])
  // A fence names a language as a file's extension does, or as GitLab writes it with a path: `js:src/app.js`.
  const known = languageForPath(`code.${language.split(':', 1)[0].toLowerCase()}`)
  if (!known) return null
  const lines = await highlightOffThread(runs.map((run) => run.split('\n')), known)
  const tokens = lines.map((run) => run.flatMap((line, index) => index ? [{ text: '\n' }, ...line] : line))
  if (started !== clearings) return tokens
  const key = keyOf(language, runs)
  if (!finished.has(key)) kept += key.length
  finished.set(key, tokens)
  for (const oldest of finished.keys()) {
    if (kept <= MAX_CHARACTERS) break
    finished.delete(oldest)
    kept -= oldest.length
  }
  return tokens
}

/** Takes the tokens of the next `length` characters off the front of `tokens`. */
export function takeTokens(tokens: SyntaxToken[], length: number): SyntaxToken[] {
  const taken: SyntaxToken[] = []
  let left = length
  while (left > 0 && tokens.length) {
    const token = tokens.shift()!
    taken.push(token.text.length > left ? { ...token, text: token.text.slice(0, left) } : token)
    if (token.text.length > left) tokens.unshift({ ...token, text: token.text.slice(left) })
    left -= token.text.length
  }
  return taken
}
