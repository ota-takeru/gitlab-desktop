import { startTransition, useEffect, useMemo, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'

import { codeBlockTokens, finishedCodeBlockTokens, takeTokens, type CodeNode, type CodePart } from '../lib/codeBlockTokens'
import type { SyntaxToken } from '../lib/syntaxHighlight'
import { markdownCode } from '../ui/markdownParts'
import { syntaxColors, tokenClass } from './syntaxColors'

/**
 * A code block, coloured by the language its fence names. It shows plain until its colours are ready. Removed lines
 * are read on their own, so that they do not end a string or a comment of the text that is there now.
 */
export function MarkdownCode({ language, parts, renderChange, ...blockProps }: { language: string; parts: CodePart[]; renderChange: (node: CodeNode, children: ReactNode) => ReactElement } & ComponentProps<'pre'>) {
  const runs = useMemo(() => {
    const shown = parts.filter(({ change }) => change?.tagName !== 'del').map(({ text }) => text).join('')
    return [shown, ...parts.filter(({ change }) => change?.tagName === 'del').map(({ text }) => text)]
  }, [parts])
  const kept = useMemo(() => finishedCodeBlockTokens(language, runs), [language, runs])
  // With the texts they are for: the block can be given other code, as when a comment is edited.
  const [ready, setReady] = useState<{ runs: string[]; tokens: SyntaxToken[][] } | null>(null)
  const tokens = ready?.runs === runs ? ready.tokens : kept
  useEffect(() => {
    if (tokens) return
    let current = true
    codeBlockTokens(language, runs).then((coloured) => { if (current && coloured) startTransition(() => setReady({ runs, tokens: coloured })) }, () => undefined)
    return () => { current = false }
  }, [language, runs, tokens])
  return <pre {...blockProps}><code className={`${markdownCode} ${syntaxColors}`}>{withTokens(parts, tokens).map(({ change, content }, index) => {
    const children = content.map((token, at) => {
      const className = tokenClass(token)
      return className ? <span className={className} key={at}>{token.text}</span> : token.text
    })
    return change ? <Change key={index} node={change} render={renderChange}>{children}</Change> : children
  })}</code></pre>
}

function Change({ children, node, render }: { children: ReactNode; node: CodeNode; render: (node: CodeNode, children: ReactNode) => ReactElement }) {
  return render(node, children)
}

/** The parts with their tokens, or with their text while there are none. */
function withTokens(parts: readonly CodePart[], tokens: readonly SyntaxToken[][] | null): { change?: CodeNode; content: SyntaxToken[] }[] {
  const shown = [...tokens?.[0] ?? []]
  let removed = 0
  return parts.map(({ change, text }) => {
    if (!tokens) return { change, content: [{ text }] }
    return { change, content: change?.tagName === 'del' ? tokens[removed += 1] : takeTokens(shown, text.length) }
  })
}
