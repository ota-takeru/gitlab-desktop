import { expect, it, onTestFinished, vi } from 'vitest'
import { keepInPlace, scrollController } from './scrollController'

function box(x: number, y: number, width = 100, height = 40) {
  const element = document.createElement('div')
  element.getBoundingClientRect = () => new DOMRect(x, y, width, height)
  return element
}

it('keeps the same clipped commit at the right edge after a prepend', () => {
  const host = box(20, 0, 300)
  const controller = scrollController(host)
  controller.register('older', box(130, 0))
  const latest = box(235, 0)
  controller.register('latest', latest)
  controller.register('offscreen', box(340, 0))
  const saved = controller.save('right')
  expect(saved).toEqual({ edge: 'right', id: 'latest', offset: -15 })
  latest.getBoundingClientRect = () => new DOMRect(435, 0, 100, 40)
  controller.restore(saved)
  expect(host.scrollLeft).toBe(200)
})

it('drops pending focus when the reader moves or a subsequent request wins', () => {
  const host = box(0, 0)
  const controller = scrollController(host)
  const mount = vi.fn()
  controller.registerWindow(['a', 'b'], mount)
  const item = box(0, 100)
  item.focus = vi.fn()
  controller.reveal('a', { focus: true })
  controller.reveal('b', { focus: true })
  controller.register('a', item)
  host.dispatchEvent(new Event('wheel'))
  controller.register('b', item)
  expect(mount).toHaveBeenCalledTimes(2)
  expect(item.focus).not.toHaveBeenCalled()
  expect(host.scrollTop).toBe(0)
})

it('measures below the sticky header and releases a hold on manual input', () => {
  const host = box(0, 10, 500, 400)
  host.style.scrollPaddingTop = '20px'
  // Only an element in the page has computed styles, the scroll padding among them.
  document.body.append(host)
  onTestFinished(() => host.remove())
  const controller = scrollController(host)
  controller.register('row', box(0, 25))
  const saved = controller.save()!
  expect(saved.offset).toBe(-5)
  controller.hold(saved)
  controller.register('row', box(0, 45))
  expect(host.scrollTop).toBe(20)
  host.dispatchEvent(new Event('pointerdown'))
  controller.register('row', box(0, 80))
  expect(host.scrollTop).toBe(20)
})

it('reports one range per batch of registrations, including changes with no resize', async () => {
  const controller = scrollController(box(0, 0, 400, 200))
  const listener = vi.fn()
  const stop = controller.subscribe(listener)
  const first = box(0, -20)
  const last = box(0, 190)
  controller.register('new-3', last)
  controller.register('old-3', last)
  controller.register('old-1', first)
  const remove = controller.register('new-1', first)
  controller.register('offscreen', box(0, 250))
  controller.register('action', box(0, -24))
  await Promise.resolve()
  expect(listener).toHaveBeenCalledTimes(1)
  expect(controller.visibleRange(id => id !== 'action')).toEqual({ first: 'old-1', last: 'new-3' })
  remove()
  await Promise.resolve()
  expect(listener).toHaveBeenCalledTimes(2)
  stop()
  controller.register('new-4', box(0, 300))
  await Promise.resolve()
  expect(listener).toHaveBeenCalledTimes(2)
})

it('does not let completion of an older hold release the current target', () => {
  const host = box(0, 0, 300, 400)
  const controller = scrollController(host)
  const first = { id: 'first', edge: 'top' as const, offset: 0 }
  controller.register('first', box(0, 0))
  controller.register('second', box(0, 0))
  controller.hold(first)
  controller.hold({ ...first, id: 'second' })
  controller.release(first)
  controller.register('second', box(0, 80))
  expect(host.scrollTop).toBe(80)
  controller.release()
})

it('leaves a scroll made without pointer or key events where it landed', () => {
  const host = box(0, 0, 300, 400)
  const controller = scrollController(host)
  const item = box(0, 0)
  item.getBoundingClientRect = () => new DOMRect(0, 684 - host.scrollTop, 200, 100)
  controller.register('thread', item)
  controller.hold({ id: 'thread', edge: 'top', offset: 0 })
  host.dispatchEvent(new Event('scroll'))
  expect(controller.holding).toBe(true)
  host.scrollTop = 100
  host.dispatchEvent(new Event('scroll'))
  expect(controller.holding).toBe(false)
  expect(host.scrollTop).toBe(100)
})

it('keeps the end when placeholders grow unless the reader has moved away', () => {
  const host = box(0, 0)
  let height = 1000
  Object.defineProperties(host, { clientHeight: { value: 200 }, scrollHeight: { get: () => height } })
  const controller = scrollController(host)
  host.scrollTop = 800
  const restore = controller.keepEnd()
  height = 1200
  restore?.()
  expect(host.scrollTop).toBe(1000)
  const interrupted = controller.keepEnd()
  host.scrollTop = 900
  height = 1400
  interrupted?.()
  expect(host.scrollTop).toBe(900)
  expect(controller.keepEnd()).toBeUndefined()
})

it('leaves an element where it is while what is above it changes', () => {
  const host = box(0, 0)
  host.dataset.scrollArea = ''
  const pressed = box(0, 300)
  host.append(pressed)
  document.body.append(host)
  onTestFinished(() => host.remove())
  host.scrollTop = 500
  keepInPlace(pressed, () => { pressed.getBoundingClientRect = () => new DOMRect(0, 120, 100, 40) })
  expect(host.scrollTop).toBe(320)
})
