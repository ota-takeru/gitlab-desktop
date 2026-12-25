import { describe, expect, it } from 'vitest'
import { blameAge, blameByLine, blameWindowStart } from './blameLines'

describe('Blame line mapping', () => {
  it('aligns request ranges at no more than 80 lines', () => {
    expect(blameWindowStart(1)).toBe(1)
    expect(blameWindowStart(500)).toBe(1)
    expect(blameWindowStart(501)).toBe(501)
    expect(blameWindowStart(1500)).toBe(1001)
  })
  it('maps GitLab blame groups to repository line numbers rather than diff indices', () => {
    const mapped = blameByLine([
      { authorName: 'A', commitId: 'a', committedAt: '', title: '', lines: ['a', 'b'] },
      { authorName: 'B', commitId: 'b', committedAt: '', title: '', lines: ['c', 'd'] },
    ], 161)
    expect(mapped.get(161)).toMatchObject({ commitId: 'a' })
    expect(mapped.get(162)).toMatchObject({ commitId: 'a' })
    expect(mapped.get(163)).toMatchObject({ commitId: 'b' })
    expect(mapped.get(165)).toBeUndefined()
  })
  it('tells new lines from old ones in the same steps for every file', () => {
    const now = Date.parse('2026-12-23T00:00:00Z')
    const age = (date: string) => blameAge(date, now)
    expect(['2026-12-22', '2026-11-20', '2026-06-01', '2025-01-01', '2019-01-01'].map(age)).toEqual([0, 1, 2, 3, 4])
    // A clock a little ahead is still new, and a commit without a time has no age.
    expect(age('2026-12-24')).toBe(0)
    expect(age('')).toBeUndefined()
  })
})
