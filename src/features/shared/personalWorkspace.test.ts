import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import type { GitLabSession, Note } from '../../types/gitlab'
import { clearPreferences, preferenceScope, scopedKey } from './preferences'
import { closeStaleTabs, lastMergeRequestScreen, markActivityRead, observeComments, openWorkspaceTab, readWorkspace, rememberMergeRequestScreen, STALE_TAB_MS, startActivity, unreadComments, usePersonalWorkspace, useWorkspaceTabs, workspaceUnreadCount } from './personalWorkspace'

const scope = preferenceScope('https://gitlab.example/GitLab', '42')
const ref = { iid: '3', projectId: '77' }
const session: GitLabSession = {
  id: 'session-1',
  instanceUrl: scope.instanceUrl,
  serverVersion: null,
  user: { id: scope.userId, name: 'Reviewer', username: 'reviewer' },
}

function makeNote(id: string, overrides: Partial<Note> = {}): Note {
  return {
    author: { id: '7', name: 'Other user', username: 'other' },
    body: `comment ${id}`,
    createdAt: '2026-10-08T10:00:00.000Z',
    id,
    position: null,
    resolvable: false,
    resolved: false,
    system: false,
    ...overrides,
  }
}

it('does not publish preference changes for unchanged comments from another watched MR', () => {
  localStorage.clear()
  let changes = 0
  const countChange = () => { changes += 1 }
  globalThis.addEventListener('gitlab-workspace-preferences-change', countChange)
  try {
    observeComments(scope, ref, [makeNote('1')], '42')
    observeComments(scope, { projectId: '77', iid: '4' }, [makeNote('2')], '42')
    observeComments(scope, ref, [makeNote('1')], '42')
    expect(changes).toBe(2)
  } finally { globalThis.removeEventListener('gitlab-workspace-preferences-change', countChange) }
})

it('evicts older MR reading markers when the shared marker budget fills', () => {
  localStorage.clear()
  for (let mr = 1; mr <= 5; mr += 1) {
    const notes = Array.from({ length: 2000 }, (_, index) => makeNote(String(mr * 2000 + index + 1)))
    observeComments(scope, { projectId: '77', iid: String(mr) }, notes, '42', true)
  }
  const data = readWorkspace(scope)
  expect(data.reading['77:1']).toBeUndefined()
  expect(Object.keys(data.reading)).toHaveLength(4)
  expect(workspaceUnreadCount(scope, { projectId: '77', iid: '5' })).toBe(0)
})

describe('personal workspace reading markers', () => {
  beforeEach(() => localStorage.clear())

  it('isolates unread markers by account and case-sensitive instance base path', () => {
    observeComments(scope, ref, [makeNote('1')], session.user.id)

    expect(workspaceUnreadCount(scope, ref)).toBe(1)
    expect(workspaceUnreadCount(preferenceScope(scope.instanceUrl, '43'), ref)).toBeUndefined()
    expect(workspaceUnreadCount(preferenceScope('https://gitlab.example/gitlab', scope.userId), ref)).toBeUndefined()
  })

  it('excludes system and own comments from unread counts', () => {
    const notes = [
      makeNote('10', { system: true }),
      makeNote('11', { author: session.user }),
      makeNote('12'),
    ]
    observeComments(scope, ref, notes, session.user.id)

    expect(unreadComments(scope, ref, notes, session.user.id)).toEqual(['12'])
    expect(workspaceUnreadCount(scope, ref)).toBe(1)
  })

  it('marks only displayed comments read', () => {
    const displayed = makeNote('21')
    const onAnotherPage = makeNote('22')
    observeComments(scope, ref, [displayed, onAnotherPage], session.user.id)
    observeComments(scope, ref, [displayed], session.user.id, true)

    expect(unreadComments(scope, ref, [displayed, onAnotherPage], session.user.id)).toEqual(['22'])
    expect(workspaceUnreadCount(scope, ref)).toBe(1)
  })

  it('keeps a read comment read when its updatedAt changes', () => {
    const original = makeNote('31', { updatedAt: '2026-10-08T10:00:00.000Z' })
    observeComments(scope, ref, [original], session.user.id, true)
    expect(workspaceUnreadCount(scope, ref)).toBe(0)

    const resolved = { ...original, resolved: true, updatedAt: '2026-10-08T11:00:00.000Z' }
    observeComments(scope, ref, [resolved], session.user.id)

    expect(unreadComments(scope, ref, [resolved], session.user.id)).toEqual([])
    expect(workspaceUnreadCount(scope, ref)).toBe(0)
  })

  it('keeps read markers stored from updatedAt before comments were read once', () => {
    const edited = makeNote('32', { updatedAt: '2026-10-08T11:00:00.000Z' })
    localStorage.setItem(scopedKey(scope, 'personal-workspace'), JSON.stringify({ reading: { [`${ref.projectId}:${ref.iid}`]: { known: { 32: edited.updatedAt }, read: { 32: edited.updatedAt } } } }))

    observeComments(scope, ref, [edited], session.user.id)

    expect(unreadComments(scope, ref, [edited], session.user.id)).toEqual([])
    expect(workspaceUnreadCount(scope, ref)).toBe(0)
  })

  it('stops counting known comments missing from a complete view', () => {
    const kept = makeNote('33')
    const deleted = makeNote('34')
    observeComments(scope, ref, [kept, deleted], session.user.id)
    observeComments(scope, ref, [kept], session.user.id)
    expect(workspaceUnreadCount(scope, ref)).toBe(2)

    observeComments(scope, ref, [kept], session.user.id, false, true)

    expect(workspaceUnreadCount(scope, ref)).toBe(1)
  })

  it('clears stored reading markers with preferences', () => {
    observeComments(scope, ref, [makeNote('41')], session.user.id)
    expect(workspaceUnreadCount(scope, ref)).toBe(1)

    clearPreferences(scope)

    expect(readWorkspace(scope).reading).toEqual({})
    expect(workspaceUnreadCount(scope, ref)).toBeUndefined()
  })
})

describe('personal workspace pins and recents', () => {
  beforeEach(() => localStorage.clear())

  it('deduplicates stored references and keeps pin and recent lists bounded', () => {
    const storageKey = scopedKey(scope, 'personal-workspace')
    const duplicateRef = { iid: '1', projectId: '77' }
    localStorage.setItem(storageKey, JSON.stringify({
      pinned: [duplicateRef, duplicateRef],
      recent: [duplicateRef, duplicateRef],
      reading: {},
      settings: { autoRefresh: true, notifyComments: false, notifyTodos: false },
    }))
    const { result } = renderHook(() => usePersonalWorkspace(session))

    expect(readWorkspace(scope).pinned).toEqual([duplicateRef])
    expect(readWorkspace(scope).recent).toEqual([duplicateRef])
    act(() => {
      for (let id = 2; id <= 102; id += 1) {
        const nextRef = { iid: String(id), projectId: '77' }
        result.current.togglePinned(nextRef)
        result.current.recordRecent(nextRef)
      }
      result.current.recordRecent(duplicateRef)
    })

    const data = readWorkspace(scope)
    expect(data.pinned).toHaveLength(100)
    expect(new Set(data.pinned.map(({ projectId, iid }) => `${projectId}:${iid}`)).size).toBe(100)
    expect(data.pinned[0]).toEqual({ iid: '102', projectId: '77' })
    expect(data.recent).toHaveLength(30)
    expect(new Set(data.recent.map(({ projectId, iid }) => `${projectId}:${iid}`)).size).toBe(30)
    expect(data.recent[0]).toEqual(duplicateRef)
  })

  it('does not render its readers again for a recorded visit, only for what they show', () => {
    let renders = 0
    const { result } = renderHook(() => { renders += 1; return usePersonalWorkspace(session) })
    const before = renders
    act(() => result.current.recordRecent(ref))
    expect(readWorkspace(scope).recent).toEqual([ref])
    expect(renders).toBe(before)
    act(() => result.current.togglePinned(ref))
    expect(renders).toBeGreaterThan(before)
    expect(result.current.pinned).toEqual([ref])
  })
})

describe('open tabs', () => {
  beforeEach(() => clearPreferences(scope))

  it('updates the retained screens for opening and pinning, but not for another visit', () => {
    const { result } = renderHook(() => useWorkspaceTabs(session))
    const workspace = renderHook(() => usePersonalWorkspace(session))
    act(() => openWorkspaceTab(scope, ref))
    const opened = result.current
    expect(opened.open).toEqual([ref])
    act(() => workspace.result.current.recordRecent(ref))
    expect(result.current).toBe(opened)
    act(() => workspace.result.current.togglePinned(ref))
    expect(result.current.pinned).toEqual([ref])
  })

  it('closes tabs not shown for three days, but not the MR on screen or a pinned one', () => {
    const start = Date.parse('2026-10-01T00:00:00.000Z')
    const shownLater = { iid: '4', projectId: '77' }
    const onScreen = { iid: '5', projectId: '77' }
    for (const item of [ref, shownLater, onScreen]) openWorkspaceTab(scope, item, start)
    renderHook(() => usePersonalWorkspace(session)).result.current.togglePinned({ iid: '6', projectId: '77' })
    openWorkspaceTab(scope, shownLater, start + STALE_TAB_MS - 60_000)

    closeStaleTabs(scope, onScreen, start + STALE_TAB_MS - 1)
    expect(readWorkspace(scope).open).toHaveLength(3)
    closeStaleTabs(scope, onScreen, start + STALE_TAB_MS)
    expect(readWorkspace(scope).open).toEqual([onScreen, shownLater])
    expect(readWorkspace(scope).pinned).toEqual([{ iid: '6', projectId: '77' }])
  })

  it('starts counting tabs opened before shown times were kept', () => {
    localStorage.setItem(scopedKey(scope, 'personal-workspace'), JSON.stringify({ open: [ref] }))
    const now = Date.parse('2026-10-01T00:00:00.000Z')
    closeStaleTabs(scope, null, now)
    expect(readWorkspace(scope).open).toEqual([ref])
    closeStaleTabs(scope, null, now + STALE_TAB_MS)
    expect(readWorkspace(scope).open).toEqual([])
  })
})

describe('last MR screens', () => {
  beforeEach(() => clearPreferences(scope))

  it('remembers the screen of each MR per account, bounded to the most recently changed MRs', () => {
    rememberMergeRequestScreen(scope, ref, 'changes')
    rememberMergeRequestScreen(scope, { iid: '4', projectId: '77' }, 'pipelines')
    expect(lastMergeRequestScreen(scope, ref)).toBe('changes')
    expect(lastMergeRequestScreen(scope, { iid: '4', projectId: '77' })).toBe('pipelines')
    expect(lastMergeRequestScreen(preferenceScope(scope.instanceUrl, '43'), ref)).toBeUndefined()

    for (let iid = 10; iid < 209; iid += 1) rememberMergeRequestScreen(scope, { iid: String(iid), projectId: '77' }, 'pipelines')
    // The first MR changed again stays; the one left untouched is dropped.
    rememberMergeRequestScreen(scope, ref, 'discussion')
    expect(lastMergeRequestScreen(scope, ref)).toBe('discussion')
    expect(lastMergeRequestScreen(scope, { iid: '4', projectId: '77' })).toBeUndefined()
  })

  it('clears the remembered screens with preferences', () => {
    rememberMergeRequestScreen(scope, ref, 'changes')
    clearPreferences(scope)
    expect(lastMergeRequestScreen(scope, ref)).toBeUndefined()
  })
})

describe('MR activity', () => {
  beforeEach(() => clearPreferences(scope))

  it('counts nothing as unread before following starts, nor events from before it', () => {
    const { result } = renderHook(() => usePersonalWorkspace(session, 'notifications'))
    expect(result.current.isActivityUnread(ref, '2026-10-10T00:00:00.000Z', null)).toBe(false)

    act(() => startActivity(scope, Date.parse('2026-10-05T00:00:00.000Z')))
    startActivity(scope, Date.parse('2026-10-09T00:00:00.000Z'))
    expect(result.current.isActivityUnread(ref, '2026-10-04T00:00:00.000Z', null)).toBe(false)
    expect(result.current.isActivityUnread(ref, '2026-10-06T00:00:00.000Z', null)).toBe(true)
  })

  it('renders only the notifications again when events are read', () => {
    let lists = 0
    let notifications = 0
    renderHook(() => { lists += 1; return usePersonalWorkspace(session) })
    renderHook(() => { notifications += 1; return usePersonalWorkspace(session, 'notifications') })
    const before = [lists, notifications]
    act(() => markActivityRead(scope, ref, '2026-10-08T00:00:00.000Z'))
    expect([lists, notifications]).toEqual([before[0], before[1] + 1])
  })

  it('reads other events up to a time, and comments only where unread comments are kept', () => {
    startActivity(scope, Date.parse('2026-10-01T00:00:00.000Z'))
    const { result } = renderHook(() => usePersonalWorkspace(session, 'notifications'))
    act(() => markActivityRead(scope, ref, '2026-10-08T00:00:00.000Z'))
    markActivityRead(scope, ref, '2026-10-03T00:00:00.000Z')

    expect(result.current.isActivityUnread(ref, '2026-10-07T00:00:00.000Z', null)).toBe(false)
    expect(result.current.isActivityUnread(ref, '2026-10-09T00:00:00.000Z', null)).toBe(true)
    expect(result.current.isActivityUnread(ref, '2026-10-07T00:00:00.000Z', '1')).toBe(true)
    act(() => result.current.markRead(ref, [makeNote('1', { createdAt: '2026-10-07T00:00:00.000Z' })]))
    expect(result.current.isActivityUnread(ref, '2026-10-07T00:00:00.000Z', '1')).toBe(false)
  })
})
