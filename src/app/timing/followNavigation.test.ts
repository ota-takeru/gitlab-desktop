import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { noteNavigation, noteScreen } from '../../lib/timings/recorder'
import { navigate } from '../router/navigation'
import { followNavigation } from './followNavigation'

vi.mock('../../lib/timings/recorder', () => ({ noteNavigation: vi.fn(), noteScreen: vi.fn() }))

let stop: () => void
beforeEach(() => {
  navigate({ place: list })
  vi.clearAllMocks()
  stop = followNavigation()
})
afterEach(() => stop())

const list = { conditions: {}, kind: 'mrList' } as const
const go = (mr?: { projectId: string; iid: string; tab?: 'changes' | 'discussion' | 'pipelines' }) => {
  vi.mocked(noteNavigation).mockClear()
  navigate({ mr, place: list })
  return vi.mocked(noteNavigation).mock.calls
}

it('names the screen it starts on', () => {
  expect(noteScreen).toHaveBeenCalledExactlyOnceWith('mrList')
})

it('times opening an MR and switching to its timed tabs, and nothing else', () => {
  expect(go({ iid: '1', projectId: '2' })).toEqual([['mr', 'mr']])
  expect(go({ iid: '1', projectId: '2', tab: 'changes' })).toEqual([['mrChanges', 'changes']])
  expect(go({ iid: '1', projectId: '2', tab: 'changes' })).toEqual([])
  expect(go({ iid: '1', projectId: '2', tab: 'pipelines' })).toEqual([['mrPipelines', undefined]])
  // Another MR on the same tab is an opening, not a switch of tabs.
  expect(go({ iid: '3', projectId: '2', tab: 'discussion' })).toEqual([['mrDiscussion', 'mr']])
  expect(go()).toEqual([['mrList', undefined]])
})
