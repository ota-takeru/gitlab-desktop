import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { TargetChip } from './Tag'

it('removes a comment target and disables its remove button when requested', () => {
  const remove = vi.fn()
  const target = (disabled: boolean) => <TargetChip disabled={disabled} onRemove={remove} removeLabel="コメント先を外す">src/example.ts:120</TargetChip>
  const view = render(target(false))
  const button = screen.getByRole('button', { name: 'コメント先を外す' })
  fireEvent.click(button)
  expect(remove).toHaveBeenCalledOnce()
  view.rerender(target(true))
  expect(button).toBeDisabled()
})
