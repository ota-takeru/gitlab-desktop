import { afterEach, expect, it } from 'vitest'
import { destination, formatLocation, locationFor, parseLocation, resolveLocation, screenKey } from './location'
import { currentHash, navigate, subscribe, takeFocus } from './navigation'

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
