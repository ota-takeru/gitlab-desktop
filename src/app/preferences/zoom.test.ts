import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { setWindowZoom } = vi.hoisted(() => ({ setWindowZoom: vi.fn(() => Promise.resolve()) }))
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }))
vi.mock('../../lib/appWindow', () => ({ setWindowZoom }))

import { installZoom, zoomPreference } from './zoom'

let uninstall = () => {}
beforeEach(() => { setWindowZoom.mockClear() })
afterEach(() => {
  uninstall()
  zoomPreference.clear()
})

it('zooms with Ctrl + the wheel only, and keeps the wheel from what is under the pointer', () => {
  uninstall = installZoom()
  const under = vi.fn()
  document.body.addEventListener('wheel', under)
  expect(fireEvent.wheel(document.body, { deltaY: -100 })).toBe(true)
  expect(under).toHaveBeenCalledTimes(1)
  expect(setWindowZoom).not.toHaveBeenCalled()

  expect(fireEvent.wheel(document.body, { ctrlKey: true, deltaY: -100 })).toBe(false)
  expect(under).toHaveBeenCalledTimes(1)
  expect(setWindowZoom).toHaveBeenLastCalledWith(1.1)
  fireEvent.wheel(document.body, { ctrlKey: true, deltaY: 100 })
  fireEvent.wheel(document.body, { ctrlKey: true, deltaY: 100 })
  expect(setWindowZoom).toHaveBeenLastCalledWith(0.9)
  document.body.removeEventListener('wheel', under)
})

it('adds up the small steps of a touchpad pinch', () => {
  uninstall = installZoom()
  for (let i = 0; i < 4; i += 1) fireEvent.wheel(window, { ctrlKey: true, deltaY: -10 })
  expect(zoomPreference.get()).toBe(100)
  fireEvent.wheel(window, { ctrlKey: true, deltaY: -10 })
  expect(zoomPreference.get()).toBe(110)
})

it('stops at the largest and smallest zoom', () => {
  uninstall = installZoom()
  for (let i = 0; i < 20; i += 1) fireEvent.wheel(window, { ctrlKey: true, deltaY: -100 })
  expect(zoomPreference.get()).toBe(200)
  for (let i = 0; i < 20; i += 1) fireEvent.wheel(window, { ctrlKey: true, deltaY: 200 })
  expect(zoomPreference.get()).toBe(50)
})

it('restores the saved zoom at start, and Ctrl+0 resets it even while typing', () => {
  zoomPreference.set(150)
  uninstall = installZoom()
  expect(setWindowZoom).toHaveBeenLastCalledWith(1.5)
  const input = document.body.appendChild(document.createElement('input'))
  fireEvent.keyDown(input, { ctrlKey: true, key: '0' })
  expect(setWindowZoom).toHaveBeenLastCalledWith(1)
  input.remove()
})
