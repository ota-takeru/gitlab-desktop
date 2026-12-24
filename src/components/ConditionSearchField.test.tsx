import { fireEvent, render, screen, within } from '@testing-library/react'
import { useRef, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ConditionSearchField, type ConditionTag } from './ConditionSearchField'

function Field({ menu, tags, value = '' }: { menu?: boolean; tags?: ConditionTag[]; value?: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  return <ConditionSearchField
    appliedLabel="applied"
    inputRef={inputRef}
    label="search"
    menu={menu ? { id: 'options', label: 'conditions', onChoose, options: [{ kind: 'author', label: 'Author' }, { kind: 'labels', label: 'Labels' }], title: 'Add' } : undefined}
    onChange={onChange}
    placeholder="search"
    submitLabel="submit"
    submitTooltip="Enter"
    tags={tags}
    value={value}
  />
}

const onChange = vi.fn()
const onChoose = vi.fn()

describe('ConditionSearchField', () => {
  beforeEach(() => onChoose.mockClear())

  it('is a plain search box without a menu', () => {
    render(<Field />)
    expect(screen.queryByRole('combobox')).toBeNull()
    fireEvent.click(screen.getByRole('textbox', { name: 'search' }))
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('lists the conditions on a click and hands back the chosen one with the field', () => {
    render(<Field menu />)
    const input = screen.getByRole('combobox', { name: 'search' })
    expect(input).toHaveAttribute('aria-expanded', 'false')
    input.focus()
    fireEvent.click(input)
    const list = screen.getByRole('listbox', { name: 'conditions' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(input).toHaveAttribute('aria-controls', list.id)
    // A click highlights nothing, so Enter still searches.
    expect(input).not.toHaveAttribute('aria-activedescendant')
    fireEvent.click(within(list).getByRole('option', { name: 'Labels' }))
    expect(onChoose).toHaveBeenCalledWith('labels', expect.any(HTMLElement))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(input)
  })

  it.each([true, false])('prevents implicit form submission only for a composing Enter (menu=%s)', menu => {
    render(<Field menu={menu} />)
    const input = screen.getByLabelText('search')
    expect(fireEvent.keyDown(input, { isComposing: true, key: 'Enter' })).toBe(false)
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true)
  })

  it('keeps the same suggestion while composing', () => {
    render(<Field menu />)
    const input = screen.getByRole('combobox', { name: 'search' })
    input.focus()
    expect(fireEvent.keyDown(input, { isComposing: true, key: 'ArrowDown' })).toBe(true)
    expect(input).toHaveAttribute('aria-expanded', 'false')

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const author = screen.getByRole('option', { name: 'Author' })
    for (const key of ['ArrowUp', 'Enter', 'Escape']) {
      expect(fireEvent.keyDown(input, { isComposing: true, key })).toBe(key !== 'Enter')
    }
    expect(input).toHaveFocus()
    expect(input).toHaveAttribute('aria-activedescendant', author.id)
    expect(onChoose).not.toHaveBeenCalled()
  })

  it('moves through the conditions with the arrow keys while the focus stays in the field', () => {
    render(<Field menu />)
    const input = screen.getByRole('combobox', { name: 'search' })
    input.focus()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const [author, labels] = within(screen.getByRole('listbox', { name: 'conditions' })).getAllByRole('option')
    expect(document.activeElement).toBe(input)
    expect(input).toHaveAttribute('aria-activedescendant', author!.id)
    expect(author).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant', labels!.id)
    // The highlight wraps round at either end.
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant', author!.id)
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(input).toHaveAttribute('aria-activedescendant', labels!.id)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChoose).toHaveBeenCalledWith('labels', expect.any(HTMLElement))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(input)
  })

  it('closes the conditions on Escape and when the focus leaves the field', () => {
    render(<Field menu />)
    const input = screen.getByRole('combobox', { name: 'search' })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(screen.getByRole('option', { name: 'Labels' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.blur(input, { relatedTarget: document.body })
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('offers separate edit and remove buttons on an editable condition', () => {
    const onOpen = vi.fn()
    const onRemove = vi.fn()
    render(<Field tags={[{ key: 'author', label: 'Author: me', onOpen, onRemove, removeLabel: 'remove author' }]} />)
    const edit = screen.getByRole('button', { name: 'Author: me' })
    const remove = screen.getByRole('button', { name: 'remove author' })
    expect(edit).not.toContainElement(remove)
    fireEvent.click(remove)
    expect(onOpen).not.toHaveBeenCalled()
    expect(onRemove).toHaveBeenCalledOnce()
    fireEvent.keyDown(edit, { key: 'Backspace' })
    expect(onRemove).toHaveBeenCalledTimes(2)
  })

  it('places applied conditions inside the search frame before the text', () => {
    render(<Field tags={[{ key: 'fixed', label: 'Fixed' }]} />)
    const input = screen.getByRole('textbox', { name: 'search' })
    const conditions = screen.getByRole('group', { name: 'applied' })
    expect(conditions.parentElement).toBe(input.parentElement)
    expect(conditions.nextElementSibling).toBe(input)
  })

  it('removes a tag that can be removed and keeps a fixed one', () => {
    const onRemove = vi.fn()
    render(<Field tags={[{ key: 'fixed', label: 'Fixed' }, { key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }]} />)
    expect(screen.getByRole('group', { name: 'applied' })).toBeTruthy()
    expect(screen.getAllByLabelText(/^remove/u)).toHaveLength(1)
    const remove = screen.getByRole('button', { name: 'remove author' })
    expect(remove.tagName).toBe('BUTTON')
    expect(remove.tabIndex).toBe(0)
    fireEvent.click(remove)
    expect(onRemove).toHaveBeenCalledOnce()
  })

  it.each([true, false])('removes one tag per Backspace from the end when there is no text, past a fixed one (menu=%s)', menu => {
    function Editable() {
      const [keys, setKeys] = useState(['state', 'author'])
      return <Field menu={menu} tags={[
        ...keys.map((key) => ({ key, label: key, onRemove: () => setKeys((current) => current.filter((other) => other !== key)), removeLabel: `remove ${key}` })),
        { key: 'fixed', label: 'fixed' },
      ]} />
    }
    render(<Editable />)
    const input = screen.getByLabelText('search')
    const labels = () => Array.from(screen.getByRole('group', { name: 'applied' }).children, (tag) => tag.textContent)
    input.focus()
    fireEvent.click(input)
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(labels()).toEqual(['state', 'fixed'])
    // The conditions to add close, as they do on typing.
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(labels()).toEqual(['fixed'])
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(labels()).toEqual(['fixed'])
    expect(input).toHaveFocus()
  })

  it('keeps the tags on Backspace while there is text, while composing and while the key is held', () => {
    const onRemove = vi.fn()
    const tags: ConditionTag[] = [{ key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }]
    const { rerender } = render(<Field tags={tags} value="a" />)
    const input = screen.getByRole('textbox', { name: 'search' })
    expect(fireEvent.keyDown(input, { key: 'Backspace' })).toBe(true)
    rerender(<Field tags={tags} />)
    fireEvent.keyDown(input, { isComposing: true, key: 'Backspace' })
    fireEvent.keyDown(input, { key: 'Backspace', repeat: true })
    expect(onRemove).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(onRemove).toHaveBeenCalledOnce()
  })
})
