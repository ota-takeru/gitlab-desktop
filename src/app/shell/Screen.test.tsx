import { fireEvent, render, screen } from '@testing-library/react'
import { Activity, createRef } from 'react'
import { expect, it, vi } from 'vitest'
import { isTauri } from '../../lib/runtime'
import { minimizeWindow } from '../../lib/appWindow'
import { AppFrame, DiffScreen } from './AppFrame'
import { Screen, TopBar } from './Screen'
import { useMaximize } from './useMaximize'

vi.mock('../../lib/runtime', () => ({ isTauri: vi.fn() }))
vi.mock('../../lib/appWindow', () => ({ minimizeWindow: vi.fn(), watchMaximized: vi.fn() }))

function Example() {
  const { setMaximized } = useMaximize()
  return <Screen hideHeaderOnMaximize header={<TopBar>Heading</TopBar>}>
    <button onClick={() => setMaximized(true)}>Expand</button>
  </Screen>
}

it('keeps the header outside scrolling and resets the expanded view on navigation', () => {
  vi.mocked(isTauri).mockReturnValue(false)
  const frame = (visible: boolean) => <AppFrame sidebar="Places" status="Online">
    <Activity mode={visible ? 'visible' : 'hidden'}><DiffScreen><Example /></DiffScreen></Activity>
  </AppFrame>
  const view = render(frame(true))
  expect(screen.getByText('Heading').closest('[data-scroll-area]')).toBeNull()
  expect(screen.getAllByRole('button')).toHaveLength(1)
  fireEvent.click(screen.getByText('Expand'))
  expect(screen.getByText('Heading')).not.toBeVisible()
  expect(screen.getByText('Places')).not.toBeVisible()
  expect(screen.getByText('Online')).toBeVisible()
  view.rerender(frame(false))
  expect(screen.getByText('Places')).toBeVisible()
  view.rerender(frame(true))
  expect(screen.getByText('Places')).not.toBeVisible()
  expect(screen.getByText('Heading')).not.toBeVisible()
})

it('keeps the native actions separate from the draggable header', () => {
  vi.mocked(isTauri).mockReturnValue(true)
  render(<AppFrame sidebar={null} status={null}><Example /></AppFrame>)
  expect(screen.getByText('Heading')).toHaveAttribute('data-tauri-drag-region')
  const minimize = screen.getByRole('button', { name: /最小化/ })
  expect(minimize).not.toHaveAttribute('data-tauri-drag-region')
  fireEvent.click(minimize)
  expect(minimizeWindow).toHaveBeenCalledOnce()
})

it('restores the position when a discarded tab mounts again', () => {
  const position = createRef<number>()
  const area = createRef<HTMLDivElement>()
  const tab = <Screen scrollRef={area} position={position}>Body</Screen>
  const view = render(tab)
  area.current!.scrollTop = 120
  view.rerender(null)
  view.rerender(tab)
  expect(area.current?.scrollTop).toBe(120)
})
