import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ListRow } from './ListRow'
import { RovingRows } from '../app/commands/RovingRows'

function List() {
  return <RovingRows>
    {['one', 'two', 'three'].map(name => <ListRow key={name} onOpen={() => undefined} actions={<button>{name} action</button>}>{name}</ListRow>)}
    <li><input aria-label="filter" /></li>
  </RovingRows>
}

describe('moveListRowFocus', () => {
  it('moves between neighbouring rows', () => {
    render(<List />)
    screen.getByRole('button', { name: 'one' }).focus()
    fireEvent.keyDown(document.activeElement!, { key: 'j' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'two' }))
    fireEvent.keyDown(document.activeElement!, { key: 'k' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'one' }))
  })

  it('moves from a row\'s action as it would from the row', () => {
    render(<List />)
    screen.getByRole('button', { name: 'two action' }).focus()
    fireEvent.keyDown(document.activeElement!, { key: 'k' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'one' }))
    screen.getByRole('button', { name: 'two action' }).focus()
    fireEvent.keyDown(document.activeElement!, { key: 'j' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'three' }))
  })

  it('leaves typing in a field alone', () => {
    render(<List />)
    const field = screen.getByRole('textbox', { name: 'filter' })
    field.focus()
    fireEvent.keyDown(field, { key: 'j' })
    expect(document.activeElement).toBe(field)
  })
})
