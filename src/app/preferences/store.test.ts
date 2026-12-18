import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createPreference, usePreference } from './store'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it('migrates old names on the first read without overriding a current setting', () => {
  const pref = createPreference('example', Number, 12, { scope: 'device', legacy: 'gitlab-desktop.example' })
  localStorage.setItem('gitlab-desktop.example', '23')
  expect(pref.get()).toBe(23)
  expect(localStorage.getItem('gitlab-desktop:device:example')).toBe('23')
  expect(localStorage.getItem('gitlab-desktop.example')).toBeNull()
  localStorage.setItem('gitlab-desktop.example', '34')
  expect(pref.get()).toBe(23)
  pref.clear()
  expect(pref.get()).toBe(12)
})

it('separates accounts and returns stable validated snapshots', () => {
  const pref = (userId: string) => createPreference<string[]>('files', raw => {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value) && value.every(entry => typeof entry === 'string') ? value : undefined
  }, [], { scope: 'account', account: { instanceUrl: 'https://EXAMPLE.com/GitLab/', userId } })
  const first = pref('1')
  localStorage.setItem('gitlab-desktop:preferences:https%3A%2F%2Fexample.com%2FGitLab:1:files', '["a"]')
  expect(first.get()).toEqual(['a'])
  expect(first.get()).toBe(first.get())
  expect(pref('2').get()).toEqual([])
  localStorage.setItem(first.key, 'bad')
  expect(first.get()).toEqual([])
})

it('updates mounted readers even when storage is blocked', () => {
  const pref = createPreference('blocked', Number, 1, { scope: 'device' })
  const a = renderHook(() => usePreference(pref))
  const b = renderHook(() => usePreference(pref))
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
  act(() => a.result.current[1](22))
  expect(b.result.current[0]).toBe(22)
  write.mockRestore()
  act(pref.clear)
  expect(b.result.current[0]).toBe(1)
})
