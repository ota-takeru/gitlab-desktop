import { expect, it, vi } from 'vitest'
import { scrollController } from './scrollController'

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
