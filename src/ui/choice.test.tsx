import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Checkbox } from './Checkbox'
import { Radio, RadioGroup } from './Radio'
import { Switch } from './Switch'

// axe leaves the label of a disabled control out of colour contrast only when the label points at the control
// (`for`) or holds an <input>. The control here is a <button> inside the label, so the label must point at it.
it.each([
  ['checkbox', () => <Checkbox checked={false} disabled label="コミットをスカッシュ" onCheckedChange={() => {}} />],
  ['switch', () => <Switch checked={false} disabled label="コミットをスカッシュ" onCheckedChange={() => {}} />],
  ['radio', () => <RadioGroup label="方式" onValueChange={() => {}} value="a"><Radio disabled label="コミットをスカッシュ" value="b" /></RadioGroup>],
] as const)('the label of a disabled %s points at its disabled button', (role, sample) => {
  render(sample())
  const control = screen.getByRole(role, { name: 'コミットをスカッシュ' })
  const label = screen.getByText('コミットをスカッシュ').closest('label')
  expect(control.tagName).toBe('BUTTON')
  expect(control).toBeDisabled()
  expect(control.id).not.toBe('')
  expect(label?.htmlFor).toBe(control.id)
})
