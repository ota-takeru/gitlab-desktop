import { toString } from 'mdast-util-to-string'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import type { Paragraph } from 'mdast'
import { describe, expect, it } from 'vitest'

import { remarkAutolinkEnd } from './markdownAutolinkEnd'

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkAutolinkEnd)

/** The parts of the first paragraph: a link as `<address>`, code as `` `text` ``, anything else as its text. */
function parts(body: string): string[] {
  return (parser.parse(body).children[0] as Paragraph).children.map((node) =>
    node.type === 'link' ? `<${node.url}>` : node.type === 'inlineCode' ? `\`${node.value}\`` : toString(node))
}

describe('the end of a bare URL', () => {
  it('ends an MR address before full-width punctuation and keeps the code after it', () => {
    expect(parts('対象 MR: https://gitlab.example/zac/zac/-/merge_requests/46562（Draft、`fix-key` → `patch_3.5.x`、コミット 794aba83・11fc2b1e）')).toEqual([
      '対象 MR: ', '<https://gitlab.example/zac/zac/-/merge_requests/46562>', '（Draft、', '`fix-key`', ' → ', '`patch_3.5.x`', '、コミット 794aba83・11fc2b1e）',
    ])
  })

  it.each([
    ['「https://a.example/b」を参照', ['「', '<https://a.example/b>', '」を参照']],
    ['https://a.example/b。次', ['<https://a.example/b>', '。次']],
    ['https://a.example、次', ['<https://a.example>', '、次']],
    ['HTTP://a.example/b？', ['<HTTP://a.example/b>', '？']],
    ['https://a.example/b`code`', ['<https://a.example/b>', '`code`']],
    ['(https://a.example/b)、次', ['(', '<https://a.example/b>', ')、次']],
    ['https://a.example/b_(c)、次', ['<https://a.example/b_(c)>', '、次']],
    ['https://a.example/b.html、次', ['<https://a.example/b.html>', '、次']],
    ['https://a.example/b?x=1&y=2#z（次）', ['<https://a.example/b?x=1&y=2#z>', '（次）']],
    ['https://a.example/一、https://a.example/二。', ['<https://a.example/一>', '、', '<https://a.example/二>', '。']],
  ])('%s', (body, expected) => { expect(parts(body)).toEqual(expected) })

  it('leaves every other URL to GFM', () => {
    expect(parts('https://a.example/設計メモ を見る')).toEqual(['<https://a.example/設計メモ>', ' を見る'])
    expect(parts('https://a.example/b. 次')).toEqual(['<https://a.example/b>', '. 次'])
    expect(parts('[https://a.example/b（次）](https://c.example/)')).toEqual(['<https://c.example/>'])
    expect(parts('<https://a.example/b（次）>')).toEqual(['<https://a.example/b（次）>'])
    expect(parts('`https://a.example/b（次）`')).toEqual(['`https://a.example/b（次）`'])
    expect(parts('xhttps://a.example/b（次）')).toHaveLength(1)
    expect(parts('https://（次）')).toEqual(['https://（次）'])
  })
})
