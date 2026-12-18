import { act, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Scroll } from '../ui/Scroll'
import { scrollController } from '../ui/scrollController'
import { WindowedList } from './WindowedList'

it('mounts a distant logical line and resolves both sides of the same display row', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({
    start: i, lines: 1, rows: new Map([[i, ['old-' + i, 'new-' + i]]]),
  }))
  render(<Scroll data-testid="host">
    <WindowedList items={items} heights={items.map(() => 20)} keep={[]}>
      {i => <div data-window-row={i} tabIndex={-1}>row {i}</div>}
    </WindowedList>
  </Scroll>)
  const host = screen.getByTestId('host')
  const controller = scrollController(host)
  expect(screen.queryByText('row 9')).toBeNull()
  act(() => controller.reveal('old-9', { focus: true }))
  const row = screen.getByText('row 9')
  expect(row).toHaveFocus()
  row.blur()
  act(() => controller.reveal('new-9', { focus: true }))
  expect(row).toHaveFocus()
})
