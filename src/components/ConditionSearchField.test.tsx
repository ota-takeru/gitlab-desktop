import { fireEvent, render, screen, within } from '@testing-library/react'
import { useRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ConditionSearchField, type ConditionTag } from './ConditionSearchField'

function Field({ menu, tags }: { menu?: boolean; tags?: ConditionTag[] }) {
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
    value=""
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

  it('removes a tag that can be removed and keeps a fixed one', () => {
    const onRemove = vi.fn()
    render(<Field tags={[{ key: 'fixed', label: 'Fixed' }, { key: 'author', label: 'Author: me', onRemove, removeLabel: 'remove author' }]} />)
    expect(screen.getByRole('group', { name: 'applied' })).toBeTruthy()
    expect(screen.getAllByLabelText(/^remove/u)).toHaveLength(1)
    fireEvent.click(screen.getByLabelText('remove author'))
    expect(onRemove).toHaveBeenCalledOnce()
  })
})
