import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { destination, formatLocation, locationFor, parseLocation, resolveLocation, screenKey } from './location'
import { back, currentHash, navigate, stepHistory, subscribe, takeFocus, useViewEntry } from './navigation'

afterEach(() => window.history.replaceState(null, '', '/'))

it('parses old links and round trips conditions, project position and note', () => {
  expect(parseLocation('#client/mr?projectId=12&iid=7').mr).toEqual({ projectId: '12', iid: '7' })
  expect(parseLocation('#client/todos').place.kind).toBe('mrList')
  const target = locationFor('code', { projectId: '12', path: 'src/名前', ref: 'a&b', mr: '12-7', tab: 'discussion', note: '9' })
  expect(parseLocation(formatLocation(target))).toEqual(target)
  expect(resolveLocation(target, 'disconnected').place.kind).toBe('settings')
  expect(resolveLocation(target, 'reauth')).toBe(target)
  expect(destination(parseLocation('#client/history')).route).toBe('projects')
  expect(screenKey(parseLocation('#client/mrs?page=2').place)).toBe(screenKey(parseLocation('#client/mrs?search=x').place))
})

it('delivers focus once and drops an interrupted request, even on return', () => {
  const stop = subscribe(() => undefined)
  const list = locationFor('mrs')
  const other = locationFor('projects')
  navigate(list, { focus: { kind: 'search' } })
  navigate(other)
  navigate(list)
  expect(takeFocus(currentHash())).toBeUndefined()
  navigate(other, { focus: { kind: 'heading' } })
  expect(takeFocus(formatLocation(list))).toBeUndefined()
  expect(takeFocus(currentHash())).toEqual({ kind: 'heading' })
  expect(takeFocus(currentHash())).toBeUndefined()
  stop()
})

it('gives a view opened in place an entry, so Back closes it before leaving the screen and Forward opens it again', async () => {
  navigate(locationFor('mrs'))
  const list = currentHash()
  navigate(locationFor('mrs', { mr: '12-7', tab: 'changes' }))
  const screen = currentHash()
  const { result } = renderHook(() => useViewEntry<string>())
  act(() => result.current.open('line 4'))
  expect(result.current.shown).toBe('line 4')
  expect(currentHash()).toBe(screen)

  act(() => stepHistory('back'))
  await waitFor(() => expect(result.current.shown).toBeNull())
  expect(currentHash()).toBe(screen)
  act(() => stepHistory('forward'))
  await waitFor(() => expect(result.current.shown).toBe('line 4'))

  // A screen opened from the view leaves it open for the return.
  act(() => { navigate(locationFor('history', { projectId: '12', sha: 'a' })) })
  expect(result.current.shown).toBe('line 4')
  act(() => stepHistory('back'))
  await waitFor(() => expect(currentHash()).toBe(screen))
  expect(result.current.shown).toBe('line 4')

  // Returning to the list steps over the view's entry and the MR's.
  act(() => back())
  await waitFor(() => expect(currentHash()).toBe(list))
})

it('takes the entry of a view with it when the view is closed', async () => {
  navigate(locationFor('mrs'))
  const list = currentHash()
  navigate(locationFor('mrs', { mr: '12-7', tab: 'changes' }))
  const screen = currentHash()
  const { result } = renderHook(() => useViewEntry<string>())
  act(() => result.current.open('line 4'))
  act(() => result.current.change('line 5'))
  expect(result.current.shown).toBe('line 5')
  act(() => result.current.close())
  expect(result.current.shown).toBeNull()
  await waitFor(() => expect(window.history.state).toEqual({ depth: 1, list }))
  expect(currentHash()).toBe(screen)
  // The next Back leaves the screen.
  act(() => stepHistory('back'))
  await waitFor(() => expect(currentHash()).toBe(list))
})
