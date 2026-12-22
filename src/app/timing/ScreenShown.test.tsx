import { render } from '@testing-library/react'
import { Activity } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import { noteShown } from '../../lib/timings/recorder'
import { ScreenReadinessContext } from '../stack/context'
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
