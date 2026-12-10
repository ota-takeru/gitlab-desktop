import { describe, expect, it } from 'vitest'

import { parseDiff } from './diffParser'
import { excerptTokens } from './diffExcerpt'

describe('excerptTokens', () => {
  it('colours removed lines with the old side and the rest with the new side', () => {
    const { lines } = parseDiff('@@ -1,2 +1,2 @@\n const a = 1\n-const b = "x"\n+let b = 2\n', 'f.ts', 'f.ts')
    const tokens = excerptTokens(lines, 'typescript')
    expect(tokens.map((line) => line.map((token) => token.text).join(''))).toEqual(lines.map((line) => line.text))
    expect(tokens[1].some((token) => token.className?.includes('hljs-string') && token.text === '"x"')).toBe(true)
    expect(tokens[2].some((token) => token.className?.includes('hljs-keyword') && token.text === 'let')).toBe(true)
  })

  it('keeps the text plain without a language', () => {
    const { lines } = parseDiff('@@ -1 +1 @@\n-a\n+b\n', 'f', 'f')
    expect(excerptTokens(lines, null)).toEqual([[{ text: 'a' }], [{ text: 'b' }]])
  })
})
