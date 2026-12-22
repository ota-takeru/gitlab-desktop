import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { FieldButton } from './FieldButton'

it('is a button named by its text, and does nothing while disabled', () => {
  const press = vi.fn()
  const { rerender } = render(<FieldButton icon={<svg aria-hidden="true" />} onClick={press}>返信</FieldButton>)
  const button = screen.getByRole('button', { name: '返信' })
  expect(button).toHaveAttribute('type', 'button')
  fireEvent.click(button)
  expect(press).toHaveBeenCalledTimes(1)

  rerender(<FieldButton disabled onClick={press}>返信</FieldButton>)
  expect(button).toBeDisabled()
  fireEvent.click(button)
  expect(press).toHaveBeenCalledTimes(1)
})
