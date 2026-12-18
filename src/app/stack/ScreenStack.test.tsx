import { act, render } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ScreenStack } from './ScreenStack'
import { useScreenReady } from './context'

it('keeps the listed screens mounted beyond the limit until they leave the list', () => {
  const view = (active: string, keep: string[]) => <ScreenStack activeKey={active} keep={keep} max={2}>{active}</ScreenStack>
  const { container, rerender } = render(view('a', ['a', 'b']))
  for (const active of ['b', 'c', 'd', 'e']) rerender(view(active, ['a', 'b']))
  // a and b are kept; of the others only the limit stays (the active one and one more).
  expect(container.children).toHaveLength(4)
  expect(container.querySelector('[data-screen-active="true"]')).toHaveTextContent('e')

  rerender(view('e', ['b']))
  expect(container.children).toHaveLength(3)
  rerender(view('e', []))
  expect(container.children).toHaveLength(2)
})

it('drops the screens beyond a lowered limit without waiting for the next screen', () => {
  const view = (active: string, max: number) => <ScreenStack activeKey={active} max={max}>{active}</ScreenStack>
  const { container, rerender } = render(view('a', 3))
  for (const active of ['b', 'c']) rerender(view(active, 3))
  expect(container.children).toHaveLength(3)

  rerender(view('c', 1))
  expect(container.children).toHaveLength(1)
  expect(container.querySelector('[data-screen-active="true"]')).toHaveTextContent('c')
})

it('keeps the last screen hidden when nothing is on view, even with a limit of one', () => {
  const view = (active: string | null) => <ScreenStack activeKey={active} max={1}>{active}</ScreenStack>
  const { container, rerender } = render(view('a'))
  rerender(view('b'))
  const b = container.querySelector('[data-screen-active="true"]')
  rerender(view(null))
  expect(container.children).toHaveLength(1)
  expect(container.firstElementChild).toBe(b)
})


beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

function Held({ label, releases }: { label: string; releases: Array<() => void> }) {
  const hold = useScreenReady()
  useEffect(() => {
    if (hold) releases.push(hold())
  }, [hold, releases])
  return <span>{label}</span>
}

it('ignores superseded reads including Back and a second request for the same screen', () => {
  const releases: Array<() => void> = []
  const focus = vi.fn()
  const view = (key: string) => <ScreenStack max={3} activeKey={key} onActivate={focus} revealWhenReady>
    <Held label={key} releases={releases} />
  </ScreenStack>
  const { rerender, container } = render(view('a'))
  const finish = (index: number) => act(() => { releases[index](); vi.advanceTimersByTime(40) })
  expect(container.querySelector('[data-state=active]')).toHaveTextContent('a')
  rerender(view('b'))
  expect(container.querySelector('[data-state=preparing]')).toHaveAttribute('inert')
  rerender(view('a'))
  expect(container.querySelector('[data-state=active]')).toHaveTextContent('a')
  rerender(view('b'))
  finish(0)
  expect(container.querySelector('[data-state=preparing]')).toHaveTextContent('b')
  rerender(view('c'))
  finish(2)
  finish(1)
  expect(container.querySelector('[data-state=active]')).toHaveTextContent('c')
  expect(focus.mock.calls.flat()).toEqual(['a', 'a', 'c'])
  expect(container.querySelector('[data-state=entering]')).toBeNull()
})

it('assigns a fresh deadline to each navigation', () => {
  const releases: Array<() => void> = []
  const view = (key: string) => <ScreenStack max={1} timeoutMs={100} activeKey={key} revealWhenReady>
    <Held label={key} releases={releases} />
  </ScreenStack>
  const { rerender, container } = render(view('a'))
  rerender(view('b'))
  act(() => vi.advanceTimersByTime(80))
  rerender(view('c'))
  act(() => vi.advanceTimersByTime(20))
  expect(container.querySelector('[data-state=preparing]')).toHaveTextContent('c')
  act(() => vi.advanceTimersByTime(80))
  expect(container.querySelector('[data-state=active]')).toHaveTextContent('c')
})

it('keeps a covered list mounted and inert until the detail closes', () => {
  const { rerender, container } = render(<ScreenStack max={1} activeKey="mr" coveredKey="list" covered="List">MR</ScreenStack>)
  const list = container.querySelector('[data-state=covered]')
  expect(list).toHaveAttribute('inert')
  expect(list).toHaveAttribute('aria-hidden', 'true')
  rerender(<ScreenStack max={1} activeKey="list">List</ScreenStack>)
  expect(container.querySelector('[data-state=active]')).toBe(list)
  expect(list).not.toHaveAttribute('inert')
})

it('does not deliver an interrupted fade’s focus, even if its animation finishes last', async () => {
  const focus = vi.fn()
  const view = (key: string) => <ScreenStack max={2} activeKey={key} onActivate={focus}>{key}</ScreenStack>
  const { container, rerender } = render(view('a'))
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getAnimations')
  const finish: Array<() => void> = []
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [{ playState: 'running', finished: new Promise<void>(resolve => finish.push(resolve)) }],
  })
  try {
    rerender(view('b'))
    expect(container.querySelector('[data-state=entering]')).toHaveTextContent('b')
    rerender(view('c'))
    await act(async () => { finish[1]() })
    await act(async () => { finish[0]() })
    expect(container.querySelector('[data-state=active]')).toHaveTextContent('c')
    expect(focus.mock.calls.flat()).toEqual(['a', 'c'])
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, 'getAnimations', original)
    else Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  }
})

it('waits for a nested tab before activating its outer screen', () => {
  const focus = vi.fn()
  const releases: Array<() => void> = []
  const { rerender } = render(<ScreenStack max={1} activeKey="list" revealWhenReady>List</ScreenStack>)
  rerender(<ScreenStack max={1} activeKey="mr" revealWhenReady onActivate={focus}>
    <ScreenStack max={1} activeKey="changes" revealWhenReady>
      <Held label="diff" releases={releases} />
    </ScreenStack>
  </ScreenStack>)
  act(() => vi.advanceTimersByTime(50))
  expect(focus).not.toHaveBeenCalled()
  act(() => { releases[0](); vi.advanceTimersByTime(50) })
  act(() => vi.advanceTimersByTime(50))
  expect(focus).toHaveBeenCalledExactlyOnceWith('mr')
})
