import { beforeEach, describe, expect, it } from 'vitest'

import { clearCodeBlockTokens, codeBlockTokens, finishedCodeBlockTokens } from './codeBlockTokens'

describe('codeBlockTokens', () => {
  beforeEach(clearCodeBlockTokens)

  it('keeps the tokens of a block for the next time it is shown', async () => {
    const tokens = await codeBlockTokens('ts', ['const a = 1\n'])
    expect(tokens?.[0].map(({ text }) => text).join('')).toBe('const a = 1\n')
    expect(finishedCodeBlockTokens('ts', ['const a = 1\n'])).toBe(tokens)
  })

  it('keeps nothing of a block that was being coloured when the kept code was cleared, as on logout', async () => {
    const colouring = codeBlockTokens('ts', ['const secret = 1\n'])
    clearCodeBlockTokens()
    expect(await colouring).not.toBeNull()
    expect(finishedCodeBlockTokens('ts', ['const secret = 1\n'])).toBeNull()
  })

  it('lets the block that was not shown for longest go once more than a million characters are kept', async () => {
    const block = (name: string) => [`// ${name}\n${'x\n'.repeat(24_000)}`]
    for (let index = 0; index < 21; index += 1) {
      await codeBlockTokens('ts', block(`${index}`))
      finishedCodeBlockTokens('ts', block('0'))
    }
    expect(finishedCodeBlockTokens('ts', block('0'))).not.toBeNull()
    expect(finishedCodeBlockTokens('ts', block('1'))).toBeNull()
    expect(finishedCodeBlockTokens('ts', block('20'))).not.toBeNull()
  })

  it('leaves a language it does not know and a very long block plain', async () => {
    expect(await codeBlockTokens('no-such-language', ['a'])).toBeNull()
    expect(await codeBlockTokens('ts', ['x'.repeat(50_001)])).toBeNull()
  })
})
