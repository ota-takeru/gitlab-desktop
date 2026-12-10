import { act, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ConditionSearchCombobox, type ConditionTag } from './ConditionSearchCombobox'

// The tests of src/components/ConditionSearchField.test.tsx, carried over to the prototype, and the keyboard
// behaviour of ConditionSearchField's implementation, one test each.

const onChange = vi.fn()
const onChoose = vi.fn()
const onSubmit = vi.fn()

function Field({ menu, tags, initial = '' }: { menu?: boolean; tags?: ConditionTag[]; initial?: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(initial)
  return <form onSubmit={(event) => { event.preventDefault(); onSubmit() }}>
    <ConditionSearchCombobox
      appliedLabel="applied"
      inputRef={inputRef}
      label="search"
      menu={menu ? { id: 'options', label: 'conditions', onChoose, options: [{ kind: 'author', label: 'Author' }, { kind: 'label', label: 'Label' }], title: 'Add' } : undefined}
      onChange={(next) => { onChange(next); setValue(next) }}
      placeholder="search"
      submitLabel="submit"
      submitTooltip="Enter"
      tags={tags}
      value={value}
    />
  </form>
}

const combobox = () => screen.getByRole('combobox', { name: 'search' })
const option = (name: string) => screen.getByRole('option', { name })
const activeOption = () => {
  const id = combobox().getAttribute('aria-activedescendant')
  return id ? document.getElementById(id)?.textContent : undefined
}

describe('ConditionSearchCombobox (carried over from ConditionSearchField)', () => {
  it('is a plain search box without a menu', () => {
    render(<Field />)
    expect(screen.queryByRole('combobox')).toBeNull()
    fireEvent.click(screen.getByRole('textbox', { name: 'search' }))
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('lists the conditions on Down and hands back the chosen one with the field', () => {
    render(<Field menu />)
    const input = combobox()
    expect(input.getAttribute('aria-expanded')).toBe('false')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(option('Author'))
    expect(onChoose).toHaveBeenCalledWith('author', expect.any(HTMLElement))
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('removes a tag that can be removed and keeps a fixed one', () => {
    const onRemove = vi.fn()
    render(<Field tags={[{ key: 'fixed', label: 'Fixed' }, { key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }]} />)
    expect(screen.getByRole('group', { name: 'applied' })).toBeTruthy()
    expect(screen.getAllByLabelText(/^remove/u)).toHaveLength(1)
    fireEvent.click(screen.getByLabelText('remove author'))
    expect(onRemove).toHaveBeenCalledOnce()
  })

  it('removes a tag with its ✕ inside the combobox and keeps a fixed one', () => {
    const onRemove = vi.fn()
    render(<Field menu tags={[{ key: 'fixed', label: 'Fixed' }, { key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }]} />)
    expect(screen.getByRole('toolbar', { name: 'applied' })).toBeTruthy()
    expect(screen.getAllByLabelText(/^remove/u)).toHaveLength(1)
    fireEvent.click(screen.getByLabelText('remove author'))
    expect(onRemove).toHaveBeenCalledOnce()
  })
})

describe('ConditionSearchCombobox keyboard and pointer', () => {
  it('names the field, its list and points aria-controls at the list while open', () => {
    render(<Field menu />)
    const input = combobox()
    expect(input.getAttribute('aria-controls')).toBeNull()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-controls')).toBe('options')
    expect(screen.getByRole('listbox', { name: 'conditions' }).id).toBe('options')
    expect(input.getAttribute('aria-haspopup')).toBe('listbox')
  })

  it('moves through the conditions with Down and Up, keeping focus in the field', () => {
    render(<Field menu />)
    const input = combobox()
    input.focus()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeOption()).toBe('Author')
    expect(option('Author').hasAttribute('data-highlighted')).toBe(true)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeOption()).toBe('Label')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(activeOption()).toBe('Author')
    expect(document.activeElement).toBe(input)
  })

  it('chooses the highlighted condition with Enter without submitting the form', () => {
    render(<Field menu />)
    const input = combobox()
    input.focus()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const allowed = fireEvent.keyDown(input, { key: 'Enter' })
    expect(allowed).toBe(false)
    expect(onChoose).toHaveBeenCalledWith('label', expect.any(HTMLElement))
    expect(input.getAttribute('aria-expanded')).toBe('false')
  })

  it('leaves Enter to the form while nothing is highlighted', () => {
    render(<Field menu />)
    const input = combobox()
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true)
    fireEvent.mouseDown(input)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    // Open with nothing highlighted: Base UI closes the list and leaves the event to the form.
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true)
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(onChoose).not.toHaveBeenCalled()
  })

  it('does not choose on Enter while an IME is composing', () => {
    render(<Field menu />)
    const input = combobox()
    input.focus()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.compositionStart(input)
    // Chrome sends keyCode 229 for keys the IME takes, the Enter that commits the conversion included.
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, which: 229, isComposing: true })
    expect(onChoose).not.toHaveBeenCalled()
    fireEvent.compositionEnd(input)
  })

  it('opens on a click in the field but not on a tag', () => {
    const onOpen = vi.fn()
    render(<Field menu tags={[{ key: 'author', label: 'Author: me', onOpen, onRemove: vi.fn(), removeLabel: 'remove author' }]} />)
    const input = combobox()
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Author: me' }))
    fireEvent.click(screen.getByRole('button', { name: 'Author: me' }))
    expect(onOpen).toHaveBeenCalledOnce()
    expect(input.getAttribute('aria-expanded')).toBe('false')
    // Base UI opens on the press (mousedown), ConditionSearchField on the click.
    fireEvent.mouseDown(input)
    expect(input.getAttribute('aria-expanded')).toBe('true')
  })

  it('opens on a press on the empty part of the field', () => {
    render(<Field menu />)
    const input = combobox()
    fireEvent.mouseDown(screen.getByRole('group'))
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(input)
  })

  it('closes on typing and passes the word on, without opening', () => {
    render(<Field menu />)
    const input = combobox()
    fireEvent.mouseDown(input)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    fireEvent.change(input, { target: { value: 'fix' } })
    expect(onChange).toHaveBeenLastCalledWith('fix')
    expect(input.getAttribute('aria-expanded')).toBe('false')
    fireEvent.change(input, { target: { value: 'fixe' } })
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect((input as HTMLInputElement).value).toBe('fixe')
  })

  it('closes on Escape and keeps focus in the field', () => {
    render(<Field menu />)
    const input = combobox()
    input.focus()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(input)
  })

  it('keeps the word and the tags on Escape while closed', () => {
    const onRemove = vi.fn()
    render(<Field initial="word" menu tags={[{ key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }]} />)
    const input = combobox()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onRemove).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect((input as HTMLInputElement).value).toBe('word')
  })

  it('keeps the word when a condition is chosen', () => {
    render(<Field initial="word" menu />)
    const input = combobox()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.click(option('Author'))
    expect(onChange).not.toHaveBeenCalled()
    expect((input as HTMLInputElement).value).toBe('word')
  })

  it('closes when focus leaves the field', async () => {
    render(<><Field menu /><button type="button">elsewhere</button></>)
    const input = combobox()
    input.focus()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-expanded')).toBe('true')
    // While open, Base UI hides the rest of the page from assistive technology (see the next test), so the button is found by its text.
    // Base UI closes in a microtask after the focus has moved.
    await act(async () => screen.getByText('elsewhere').focus())
    expect(input.getAttribute('aria-expanded')).toBe('false')
  })

  it('hides the rest of the page and adds English "Dismiss" buttons while open (Base UI behaviour, not in ConditionSearchField)', () => {
    render(<><Field menu /><button type="button">elsewhere</button></>)
    const input = combobox()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getByText('elsewhere').getAttribute('aria-hidden')).toBe('true')
    // Rendered beside the input and after the popup whenever the input is outside the popup, even with modal false.
    expect(document.querySelectorAll('[role="button"][aria-label="Dismiss"]')).toHaveLength(2)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.getByText('elsewhere').getAttribute('aria-hidden')).toBeNull()
    expect(document.querySelectorAll('[aria-label="Dismiss"]')).toHaveLength(0)
  })

  it('removes the last removable tag with Backspace in the empty field (Base UI behaviour, not in ConditionSearchField)', () => {
    const onRemove = vi.fn()
    render(<Field menu tags={[{ key: 'fixed', label: 'Fixed' }, { key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }]} />)
    fireEvent.keyDown(combobox(), { key: 'Backspace' })
    expect(onRemove).toHaveBeenCalledOnce()
  })

  it('leaves a fixed last tag on Backspace', () => {
    const onRemove = vi.fn()
    render(<Field menu tags={[{ key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }, { key: 'fixed', label: 'Fixed' }]} />)
    fireEvent.keyDown(combobox(), { key: 'Backspace' })
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('does not open with no conditions to add', () => {
    function Empty() {
      const inputRef = useRef<HTMLInputElement>(null)
      return <ConditionSearchCombobox inputRef={inputRef} label="search" menu={{ id: 'options', label: 'conditions', onChoose, options: [], title: 'Add' }} onChange={onChange} placeholder="" submitLabel="submit" submitTooltip="Enter" value="" />
    }
    render(<Empty />)
    fireEvent.keyDown(combobox(), { key: 'ArrowDown' })
    expect(combobox().getAttribute('aria-expanded')).toBe('false')
  })
})
