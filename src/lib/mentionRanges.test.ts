import { describe, expect, it, vi } from 'vitest'

import { markdownParser } from './markdownParser'
import { findMentionRanges, findTextMentionRanges, mentionsUser } from './mentionRanges'

const usernames = (markdown: string) => findMentionRanges(markdown).map((range) => range.username)

describe('findMentionRanges', () => {
  it('skips Markdown parsing when there is no mention marker', () => {
    const parse = vi.spyOn(markdownParser, 'parse')
    try {
      expect(findMentionRanges('**No mention here**')).toEqual([])
      expect(parse).not.toHaveBeenCalled()
    } finally {
      parse.mockRestore()
    }
  })

  it('finds user mentions with their offsets, leaving out a trailing full stop', () => {
    const text = '@ota と @Sato_2. を確認'
    expect(findMentionRanges(text)).toEqual([{ end: 4, start: 0, username: 'ota' }, { end: 14, start: 7, username: 'Sato_2' }])
    expect(text.slice(7, 14)).toBe('@Sato_2')
  })

  it('keeps a name with a hyphen or a dot inside whole', () => {
    expect(usernames('(@ota-bot, @first.last)')).toEqual(['ota-bot', 'first.last'])
  })

  // GitLab's `User.reference_pattern`: `(?<!\w)@` and a namespace path that does not start with `-` or end with `.`.
  it('reads names as GitLab does', () => {
    expect(usernames('確認お願いします@ota')).toEqual(['ota'])
    expect(usernames('see/@ota, x.@sato -@kato')).toEqual(['ota', 'sato', 'kato'])
    expect(usernames('@ota- @-sato @_kato @.dot.')).toEqual(['ota-', '_kato', '.dot'])
    expect(usernames('@太郎 @@ota')).toEqual(['ota'])
  })

  it('leaves out addresses, group mentions, @all, code and links', () => {
    const text = 'mail@example.com a@b @group/sub @all `@ota`\n```\n@sato\n```\n[@suzuki](https://example.com) <https://example.com/@ito> @kato'
    expect(findMentionRanges(text)).toEqual([{ end: text.length, start: text.indexOf('@kato'), username: 'kato' }])
  })

  it('keeps the offsets of the Markdown around escapes and formatting', () => {
    const text = '**太字** \\* @ota _and_ @sato'
    expect(findMentionRanges(text).map((range) => text.slice(range.start, range.end))).toEqual(['@ota', '@sato'])
  })
})

describe('mentionsUser', () => {
  it('finds the user\'s own mention, not a longer name, an address, a group or code', () => {
    expect(mentionsUser('@reviewer please check', 'reviewer')).toBe(true)
    expect(mentionsUser('thanks @Reviewer.', 'reviewer')).toBe(true)
    expect(mentionsUser('cc (@reviewer)', 'reviewer')).toBe(true)
    expect(mentionsUser('@reviewer-bot please check', 'reviewer')).toBe(false)
    expect(mentionsUser('@reviewer.team please check', 'reviewer')).toBe(false)
    expect(mentionsUser('mail me at a@reviewer.example', 'reviewer')).toBe(false)
    expect(mentionsUser('@group/reviewer please check', 'reviewer')).toBe(false)
    expect(mentionsUser('run `notify @reviewer`', 'reviewer')).toBe(false)
  })
})

describe('findTextMentionRanges', () => {
  it('reads plain text as it is, without Markdown syntax', () => {
    // As Markdown these would be an indented code block and a link; as a rich editor's text they are words.
    expect(findTextMentionRanges('    @ota [@sato](x)')).toEqual([
      { end: 8, start: 4, username: 'ota' },
      { end: 15, start: 10, username: 'sato' },
    ])
    expect(findMentionRanges('    @ota [@sato](x)')).toEqual([])
  })
})
