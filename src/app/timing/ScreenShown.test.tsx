import { render } from '@testing-library/react'
import { Activity } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import { noteShown } from '../../lib/timings/recorder'
import { ScreenActiveContext, ScreenReadinessContext } from '../stack/context'
import { ScreenShown } from './ScreenShown'

vi.mock('../../lib/timings/recorder', () => ({ noteShown: vi.fn() }))
beforeEach(() => { vi.clearAllMocks() })

const hold = () => () => undefined

it('waits until the screen being prepared shows', () => {
  const content = (held: boolean) => <ScreenReadinessContext.Provider value={held ? hold : null}><ScreenShown content="mr" /></ScreenReadinessContext.Provider>
  const { rerender } = render(content(true))
  expect(noteShown).not.toHaveBeenCalled()
  rerender(content(false))
  expect(noteShown).toHaveBeenCalledExactlyOnceWith('mr', false, undefined)
})

it('notes a kept screen as kept each time it shows again', () => {
  const content = (shown: boolean) => <Activity mode={shown ? 'visible' : 'hidden'}><ScreenShown content="changes" /></Activity>
  const { rerender } = render(content(true))
  rerender(content(false))
  rerender(content(true))
  expect(vi.mocked(noteShown).mock.calls.map(([, kept]) => kept)).toEqual([false, true])
})

it('notes a screen returned to before it was hidden, and each showing once', () => {
  const content = (mode: 'visible' | 'hidden', active: boolean) => <Activity mode={mode}><ScreenActiveContext value={active}><ScreenShown content="changes" /></ScreenActiveContext></Activity>
  // Fades in, then becomes active.
  const { rerender } = render(content('visible', false))
  rerender(content('visible', true))
  expect(noteShown).toHaveBeenCalledTimes(1)
  // Under the next screen while that one fades in.
  rerender(content('visible', false))
  expect(noteShown).toHaveBeenCalledTimes(1)
  rerender(content('visible', true))
  expect(noteShown).toHaveBeenCalledTimes(2)
  rerender(content('visible', false))
  rerender(content('hidden', false))
  rerender(content('visible', false))
  rerender(content('visible', true))
  expect(vi.mocked(noteShown).mock.calls.map(([, kept]) => kept)).toEqual([false, true, true])
})
