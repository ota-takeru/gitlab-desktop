import { act, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'

import { clearRecentFailures, noteFailure } from '../../lib/recentFailures'
import { FailureList } from './FailureList'

beforeEach(() => clearRecentFailures())

it('lists why requests failed, newest first, and counts the same failure in a row once', () => {
  render(<FailureList />)
  expect(screen.getByText('失敗はありません。')).toBeInTheDocument()

  act(() => {
    // Without a technical reason there is nothing to add to the message already shown.
    noteFailure({ message: '入力が正しくありません。' })
    noteFailure({ detail: 'HTTP 502 Bad Gateway', message: 'サーバーエラー' })
    noteFailure({ detail: 'HTTP 502 Bad Gateway', message: 'サーバーエラー' })
    noteFailure({ detail: 'invalid peer certificate: UnknownIssuer', message: '接続できません' })
  })
  const rows = within(screen.getByRole('list', { name: '直近の失敗' })).getAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(rows[0]).toHaveTextContent('接続できませんinvalid peer certificate: UnknownIssuer')
  expect(rows[1]).toHaveTextContent('2回サーバーエラーHTTP 502 Bad Gateway')

  act(() => { for (let index = 0; index < 30; index++) noteFailure({ detail: `HTTP ${index}`, message: 'm' }) })
  expect(screen.getAllByRole('listitem')).toHaveLength(20)

  act(() => clearRecentFailures())
  expect(screen.getByText('失敗はありません。')).toBeInTheDocument()
})
