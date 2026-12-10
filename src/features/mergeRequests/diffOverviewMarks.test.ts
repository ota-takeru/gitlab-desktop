import { describe, expect, it } from 'vitest'

import { parseDiff } from './diffParser'
import { rulerMarks } from './diffOverviewMarks'

describe('rulerMarks', () => {
  it('joins runs of one kind and draws comments and matches over the changes', () => {
    const { lines } = parseDiff('@@ -1,3 +1,4 @@\n a\n-b\n+c\n+d\n e\n', 'f.ts', 'f.ts')
    expect(rulerMarks(lines, new Set([3]), new Set([0, 1]), 1)).toEqual([
      { count: 1, kind: 'remove', start: 1 },
      { count: 2, kind: 'add', start: 2 },
      { count: 1, kind: 'thread', start: 3 },
      { count: 2, kind: 'search', start: 0 },
      { count: 1, kind: 'active', start: 1 },
    ])
  })
})
