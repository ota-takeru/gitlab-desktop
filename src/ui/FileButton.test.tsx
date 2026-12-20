import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { FileButton } from './FileButton'

it('opens the picker from a native button and accepts the same file twice', () => {
  const select = vi.fn()
  render(<FileButton inputLabel="選択" label="添付" onSelect={select}>+</FileButton>)
  const button = screen.getByRole('button', { name: '添付' })
  expect(button).toHaveAttribute('type', 'button')
  const input = screen.getByLabelText('選択')
  const open = vi.spyOn(input, 'click')
  fireEvent.click(button)
  expect(open).toHaveBeenCalledTimes(1)
  const file = new File(['text'], 'note.txt')
  fireEvent.change(input, { target: { files: [] } })
  fireEvent.change(input, { target: { files: [file] } })
  fireEvent.change(input, { target: { files: [file] } })
  expect(select.mock.calls).toEqual([[file], [file]])
})
