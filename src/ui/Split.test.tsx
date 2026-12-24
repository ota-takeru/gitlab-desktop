import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Scroll } from './Scroll'
import { Split } from './Split'
import { useScrollElement } from './useScrollElement'

it('previews only the dragged side and commits on release, with reversed movement on the right', () => {
  const start = { content: 'files', width: 240, min: 160, max: 400, defaultWidth: 240, label: 'files', onWidthChange: vi.fn() }
  const end = { ...start, label: 'outline', content: 'outline', onWidthChange: vi.fn() }
  render(<Split start={start} end={end}>diff</Split>)
  const handle = screen.getByRole('separator', { name: 'outline' })
  const column = screen.getByText('outline')
  fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 })
  fireEvent.pointerMove(handle, { clientX: 450, pointerId: 1 })
  expect(column.style.getPropertyValue('--resize-preview')).toBe('290px')
  expect(end.onWidthChange).not.toHaveBeenCalled()
  fireEvent.pointerUp(handle, { pointerId: 1 })
  expect(column.style.getPropertyValue('--resize-preview')).toBe('')
  expect(end.onWidthChange).toHaveBeenCalledWith(290)
  fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 })
  fireEvent.pointerMove(handle, { clientX: 480, pointerId: 1 })
  expect(column.style.getPropertyValue('--resize-preview')).toBe('260px')
  fireEvent.pointerCancel(handle, { pointerId: 1 })
  expect(end.onWidthChange).toHaveBeenCalledTimes(1)
  expect(column.style.getPropertyValue('--resize-preview')).toBe('')
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(end.onWidthChange).toHaveBeenLastCalledWith(224)
  expect(start.onWidthChange).not.toHaveBeenCalled()
})

it('changes a column from the width it is seen at, where less is left than it was given', () => {
  const end = { content: 'outline', width: 400, min: 160, max: 800, defaultWidth: 240, label: 'outline', onWidthChange: vi.fn() }
  render(<Split start={{ ...end, content: 'files', label: 'files' }} end={end}>diff</Split>)
  const handle = screen.getByRole('separator', { name: 'outline' })
  Object.defineProperty(screen.getByText('outline'), 'offsetWidth', { value: 300 })
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(end.onWidthChange).toHaveBeenLastCalledWith(284)
  // Asked for more than there is room for, it does not lose the width it was given.
  fireEvent.keyDown(handle, { key: 'ArrowLeft' })
  expect(end.onWidthChange).toHaveBeenLastCalledWith(416)
  fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 })
  fireEvent.pointerUp(handle, { pointerId: 1 })
  expect(end.onWidthChange).toHaveBeenCalledTimes(2)
  // Dragged further than there is room, it keeps what is seen.
  fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 })
  fireEvent.pointerMove(handle, { clientX: 200, pointerId: 1 })
  fireEvent.pointerUp(handle, { pointerId: 1 })
  expect(end.onWidthChange).toHaveBeenLastCalledWith(300)
})

it('provides the nearest scroll area', () => {
  function Jump() {
    const area = useScrollElement()
    return <button onClick={() => { if (area?.current) area.current.scrollTop = 80 }}>jump</button>
  }
  const { container } = render(<Scroll><Scroll><Jump /></Scroll></Scroll>)
  const button = screen.getByRole('button')
  fireEvent.click(button)
  expect(button.parentElement?.scrollTop).toBe(80)
  expect(container.firstElementChild?.scrollTop).toBe(0)
})
