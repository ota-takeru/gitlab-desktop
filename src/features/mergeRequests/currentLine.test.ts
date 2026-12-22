import { beforeEach, describe, expect, it, vi } from 'vitest'

import { queryGitLab } from '../../lib/gitlab'
import type { Diff, GitLabQuery, Position } from '../../types/gitlab'
import { findCurrentLine, lineAfter } from './currentLine'
import { parseDiff } from './diffParser'

vi.mock('../../lib/gitlab', () => ({ createRequestId: () => 'request', queryGitLab: vi.fn() }))

const parsed = (diff: string) => parseDiff(diff, 'a.ts', 'a.ts')
const fileDiff = (diff: string, changes: Partial<Diff> = {}): Diff => ({ collapsed: false, deletedFile: false, diff, newFile: false, newPath: 'a.ts', oldPath: 'a.ts', renamedFile: false, tooLarge: false, ...changes })

describe('lineAfter', () => {
  const diff = parsed('@@ -3,3 +3,4 @@\n three\n-four\n+4\n+4.5\n five\n@@ -20,0 +22,2 @@\n+a\n+b\n@@ -30,2 +33,0 @@\n-thirty\n-thirty-one\n')

  it.each([
    ['before every change', 2, 2],
    ['unchanged beside a change', 3, 3],
    ['edited', 4, null],
    ['unchanged after a change', 5, 6],
    ['between hunks', 20, 21],
    ['right after lines added without context', 21, 24],
    ['removed', 31, null],
    ['after every change', 32, 33],
  ])('a line %s', (_name, line, expected) => {
    expect(lineAfter(diff, line)).toBe(expected)
  })

  it('does not guess from a diff that was cut off', () => {
    expect(lineAfter(parsed('@@ -1,5 +1,5 @@\n one\n'), 9)).toBeUndefined()
  })
})

describe('findCurrentLine', () => {
  const versions = { baseSha: 'base-2', headSha: 'head-2', startSha: 'base-2' }
  const written: Position = { baseSha: 'base-1', headSha: 'head-1', newLine: 2, newPath: 'a.ts', oldLine: 2, oldPath: 'a.ts', positionType: 'text', startSha: 'base-1' }
  const find = (position: Position) => findCurrentLine({ iid: '1', position, projectId: '7', sessionId: 'session', versions })
  let compared: { data: Diff[]; completeness: string }
  let pages: Diff[][]

  beforeEach(() => {
    compared = { completeness: 'complete', data: [] }
    pages = [[fileDiff('@@ -1,2 +1,3 @@\n one\n two\n+three\n')]]
    vi.mocked(queryGitLab).mockReset().mockImplementation(async ({ mode, query }: { mode: string; query: GitLabQuery }) => {
      if (mode === 'cache') return null as never
      if (query.kind === 'versionCompare') return compared as never
      if (query.kind !== 'diffs') throw new Error(query.kind)
      return { completeness: 'complete', data: pages[query.page - 1], nextPage: query.page < pages.length ? query.page + 1 : null } as never
    })
  })

  it('keeps the number of a line in a file the push left alone', async () => {
    expect(await find(written)).toEqual({ position: { ...versions, newLine: 2, newPath: 'a.ts', oldLine: 2, oldPath: 'a.ts', positionType: 'text' }, state: 'found' })
  })

  it('follows a file renamed between the versions, on a later page of the diff', async () => {
    compared.data = [fileDiff('', { newPath: 'b.ts', renamedFile: true })]
    pages = [[fileDiff('@@ -1,1 +1,1 @@\n-x\n+y\n', { newPath: 'other.ts', oldPath: 'other.ts' })], [fileDiff('@@ -1,2 +1,3 @@\n one\n two\n+three\n', { newPath: 'b.ts', renamedFile: true })]]
    expect(await find(written)).toMatchObject({ position: { newLine: 2, newPath: 'b.ts', oldPath: 'a.ts' }, state: 'found' })
  })

  it('looks for a removed line on the base side', async () => {
    pages = [[fileDiff('@@ -1,2 +1,1 @@\n one\n-two\n')]]
    expect(await find({ ...written, newLine: undefined })).toMatchObject({ position: { newLine: undefined, oldLine: 2 }, state: 'found' })
    expect(vi.mocked(queryGitLab).mock.calls.map(([input]) => input.query)).toContainEqual({ fromSha: 'base-1', iid: '1', kind: 'versionCompare', projectId: '7', toSha: 'base-2' })
  })

  it('does not take a missing file of a comparison that was cut off for an unchanged one', async () => {
    compared.completeness = 'truncated'
    expect(await find(written)).toEqual({ state: 'unknown' })
  })

  it('reports a deleted file and a file no longer in the diff', async () => {
    compared.data = [fileDiff('', { deletedFile: true })]
    expect(await find(written)).toEqual({ state: 'changed' })
    compared.data = []
    pages = [[]]
    expect(await find(written)).toEqual({ state: 'notInDiff' })
  })
})
