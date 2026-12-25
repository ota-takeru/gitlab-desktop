import { fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { keyMapWrapper } from '../../test/WithKeyMap'
import { ScreenActiveRefContext } from '../stack/context'
import { useClickElsewhere, useDismiss } from './useCommands'
import { windowControls } from './useOutsideClick'

function Edit({ cancel, outsideClick }: { cancel: () => void; outsideClick: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  useDismiss(cancel, { outsideClick, scope: root })
  return <div ref={root}><input aria-label="field" /></div>
}

function show(outsideClick = true) {
  const cancel = vi.fn()
  const act = vi.fn()
  render(<><Edit cancel={cancel} outsideClick={outsideClick} /><button onClick={act} type="button">elsewhere</button><p>text</p><div {...windowControls}><button type="button">close window</button></div></>, { wrapper: keyMapWrapper() })
  return { act, cancel }
}

const field = () => screen.getByRole('textbox')
const button = (name: string) => screen.getByRole('button', { name })
function click(target: Element, from = target, moved = 0) {
  fireEvent.pointerDown(from, { clientX: 0, clientY: 0 })
  fireEvent.click(target, { clientX: moved, clientY: 0 })
}

afterEach(() => { vi.restoreAllMocks() })

it('dismisses on a click elsewhere, which still does what it was made for', () => {
  const { act, cancel } = show()
  click(field())
  expect(cancel).not.toHaveBeenCalled()
  click(button('elsewhere'))
  expect(cancel).toHaveBeenCalledOnce()
  expect(act).toHaveBeenCalledOnce()
})

it('waits for the click, and takes no press that began in the field', () => {
  const { cancel } = show()
  fireEvent.pointerDown(button('elsewhere'))
  expect(cancel).not.toHaveBeenCalled()
  // Text selected in the field, let go past its end.
  click(document.querySelector('p')!, field(), 80)
  expect(cancel).not.toHaveBeenCalled()
})

it('does not take a click made with the keyboard for one elsewhere after an earlier press', () => {
  const { cancel } = show()
  fireEvent.pointerDown(button('elsewhere'), { button: 2 })
  fireEvent.click(field())
  expect(cancel).not.toHaveBeenCalled()
})

it('stays open while text is dragged over, but not because text is still selected', () => {
  const { cancel } = show()
  vi.spyOn(globalThis, 'getSelection').mockReturnValue({ isCollapsed: false } as Selection)
  click(screen.getByText('text'), undefined, 80)
  expect(cancel).not.toHaveBeenCalled()
  click(button('elsewhere'))
  expect(cancel).toHaveBeenCalledOnce()
})

it('leaves out the window\'s buttons and what is drawn over the app', () => {
  const { cancel } = show()
  click(button('close window'))
  const popup = document.body.appendChild(document.createElement('button'))
  click(popup)
  popup.remove()
  expect(cancel).not.toHaveBeenCalled()
})

it('leaves the edit open for a press that ends an IME conversion', () => {
  const { cancel } = show()
  fireEvent.compositionStart(field())
  fireEvent.pointerDown(button('elsewhere'))
  fireEvent.compositionEnd(field())
  fireEvent.click(button('elsewhere'))
  expect(cancel).not.toHaveBeenCalled()
  click(button('elsewhere'))
  expect(cancel).toHaveBeenCalledOnce()
})

it('takes the second click of a double click for the first one\'s', () => {
  const { cancel } = show()
  fireEvent.pointerDown(button('elsewhere'))
  fireEvent.click(button('elsewhere'), { detail: 2 })
  expect(cancel).not.toHaveBeenCalled()
})

it('leaves out a column being resized, the elements the caller names, and a screen left for another', () => {
  const cancel = vi.fn()
  const active = { current: true }
  function Named() {
    const root = useRef<HTMLDivElement>(null)
    useClickElsewhere(root, cancel, { except: '[data-line-action]' })
    return <div ref={root} />
  }
  render(<ScreenActiveRefContext value={active}><Named /><div aria-label="width" role="separator" /><button data-line-action="1" type="button">+</button><button type="button">elsewhere</button></ScreenActiveRefContext>, { wrapper: keyMapWrapper() })
  click(screen.getByRole('separator'), undefined, 40)
  click(button('+'))
  active.current = false
  click(button('elsewhere'))
  expect(cancel).not.toHaveBeenCalled()
  active.current = true
  click(button('elsewhere'))
  expect(cancel).toHaveBeenCalledOnce()
})

it('is only for the callers that ask for it', () => {
  const { cancel } = show(false)
  click(button('elsewhere'))
  expect(cancel).not.toHaveBeenCalled()
})
