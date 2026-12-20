import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { Checkbox } from './Checkbox'
import { Radio, RadioGroup } from './Radio'
import { ToggleGroup, ToggleGroupItem } from './ToggleGroup'
import { Switch } from './Switch'

// axe leaves the label of a disabled control out of colour contrast only when the label points at the control
// (`for`) or holds an <input>. The control here is a <button> inside the label, so the label must point at it.
it.each([
  ['checkbox', () => <Checkbox checked={false} disabled onCheckedChange={() => {}}>コミットをスカッシュ</Checkbox>],
  ['switch', () => <Switch checked={false} disabled onCheckedChange={() => {}}>コミットをスカッシュ</Switch>],
  ['radio', () => <RadioGroup label="方式" onValueChange={() => {}} value="a"><Radio disabled value="b">コミットをスカッシュ</Radio></RadioGroup>],
] as const)('the label of a disabled %s points at its disabled button', (role, sample) => {
  render(sample())
  const control = screen.getByRole(role, { name: 'コミットをスカッシュ' })
  const label = screen.getByText('コミットをスカッシュ').closest('label')
  expect(control.tagName).toBe('BUTTON')
  expect(control).toBeDisabled()
  expect(control.id).not.toBe('')
  expect(label?.htmlFor).toBe(control.id)
})

it('keeps the longer accessible name and toggles when the visible caption is clicked', () => {
  const change = vi.fn()
  render(<Switch aria-label="アーカイブ済みを含める" checked={false} onCheckedChange={change} size="sm">アーカイブ済み</Switch>)
  const button = screen.getByRole('switch', { name: 'アーカイブ済みを含める' })
  fireEvent.click(screen.getByText('アーカイブ済み'))
  expect(button).toHaveAttribute('type', 'button')
  expect(change).toHaveBeenCalledExactlyOnceWith(true)
})

it('does not render an empty label around a standalone checkbox', () => {
  render(<Checkbox aria-label="下書きを選択" checked={false} onCheckedChange={() => {}} />)
  expect(screen.getByRole('checkbox', { name: '下書きを選択' }).closest('label')).toBeNull()
})

it('reports null on a second press unless a mode is required', () => {
  const change = vi.fn()
  const item = <ToggleGroupItem value="open">Open</ToggleGroupItem>
  const view = render(<ToggleGroup label="Filter" value="open" onValueChange={change}>{item}</ToggleGroup>)
  fireEvent.click(screen.getByText('Open'))
  expect(change).toHaveBeenCalledWith(null)
  view.rerender(<ToggleGroup label="Filter" value={null} onValueChange={change}>{item}</ToggleGroup>)
  expect(screen.getByText('Open')).toHaveAttribute('aria-pressed', 'false')
  view.rerender(<ToggleGroup required label="Mode" value="open" onValueChange={change}>{item}</ToggleGroup>)
  fireEvent.click(screen.getByText('Open'))
  expect(change).toHaveBeenCalledTimes(1)
})
