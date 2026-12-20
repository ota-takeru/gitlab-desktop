import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Field, FieldError, FieldLabel } from './Field'
import { Input } from './Input'
import { EditorTextArea, TextArea } from './TextArea'

it.each([Input, TextArea, EditorTextArea])('$name passes only the edited text to onValueChange', Control => {
  const change = vi.fn()
  render(<Control aria-label="本文" value="" onValueChange={change} />)
  const input = screen.getByRole('textbox', { name: '本文' })
  fireEvent.compositionStart(input)
  fireEvent.input(input, { target: { value: 'に' }, isComposing: true })
  fireEvent.compositionEnd(input)
  fireEvent.input(input, { target: { value: '日本' } })
  expect(change.mock.calls).toEqual([['に'], ['日本']])
})

it('notifies the editor when its focused text area is disabled', () => {
  const blur = vi.fn()
  const view = render(<EditorTextArea aria-label="本文" value="" onBlur={blur} />)
  fireEvent.focus(screen.getByRole('textbox', { name: '本文' }))
  view.rerender(<EditorTextArea aria-label="本文" value="" disabled onBlur={blur} />)
  expect(blur).toHaveBeenCalledWith()
})

it('links a fixed field label and shows its error only when invalid', () => {
  const field = (invalid: boolean) => (
    <Field invalid={invalid}>
      <FieldLabel accessibleName="MRの更新日（開始）">開始</FieldLabel>
      <Input />
      <FieldError>日付を入力してください</FieldError>
    </Field>
  )
  const view = render(field(false))
  const input = screen.getByRole('textbox', { name: 'MRの更新日（開始）' })
  expect(screen.queryByText('日付を入力してください')).toBeNull()
  view.rerender(field(true))
  expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(input).toHaveAccessibleDescription('日付を入力してください')
})

it('focuses the control on a frame click but leaves trailing actions alone', () => {
  render(<Input aria-label="検索" trailing={<button>実行</button>} />)
  const input = screen.getByRole('textbox')
  fireEvent.click(input.parentElement!)
  expect(input).toHaveFocus()
  const action = screen.getByRole('button')
  action.focus()
  fireEvent.click(action)
  expect(action).toHaveFocus()
})
