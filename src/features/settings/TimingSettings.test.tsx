import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { recordTimings } from '../../app/timing/timingPreference'
import type { TimingData } from '../../lib/timings/record'
import { canRecordTimings, clearTimings, readTimings } from '../../lib/timings/recorder'
import { TimingSettings } from './TimingSettings'
// Loaded here, so the first test does not wait for its import.
import './TimingDialog'

vi.mock('../../lib/timings/recorder', () => ({ canRecordTimings: vi.fn(), clearTimings: vi.fn(), readTimings: vi.fn() }))

const at = Date.now()
const none = { before: 0, blocking: 0, http: 0, layout: 0, network: 0, save: 0, saved: 0, script: 0, wait: 0 }
const recorded: TimingData = {
  days: [],
  records: [
    { ...none, at, from: 'network', http: 210, kept: false, kind: 'open', network: 250, operation: 'openMrChanges', render: 90, shown: 340, version: '1.0.0' },
    { ...none, at: at - 10 * 86_400_000, from: 'memory', kept: true, kind: 'open', operation: 'discussion', render: 12, shown: 12, version: '1.0.0' },
  ],
}

beforeEach(() => {
  vi.mocked(canRecordTimings).mockReset().mockReturnValue(true)
  vi.mocked(readTimings).mockReset().mockResolvedValue(recorded)
  vi.mocked(clearTimings).mockReset().mockResolvedValue()
  recordTimings.set(true)
})
afterEach(() => { vi.restoreAllMocks() })

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TimingSettings /></QueryClientProvider>)

it('records unless it is switched off, and keeps the choice', () => {
  show()
  const record = screen.getByRole('checkbox', { name: '操作にかかった時間を記録する' })
  expect(record).toBeChecked()
  fireEvent.click(record)
  expect(record).not.toBeChecked()
  expect(recordTimings.get()).toBe(false)
})

it('shows what each operation took, for the days chosen', async () => {
  show()
  fireEvent.click(screen.getByRole('button', { name: '記録を見る' }))
  const opens = await screen.findByRole('region', { name: '開く操作' })
  expect(within(opens).getByText('MRを開く（変更の最初の行まで）')).toBeVisible()
  expect(within(opens).getAllByText(/340/)).not.toHaveLength(0)
  expect(within(opens).queryByText('議論タブに切り替え')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '30日間' }))
  expect(within(opens).getByText('議論タブに切り替え')).toBeVisible()
  expect(within(opens).getByText('前に開いたまま保持していた画面')).toBeVisible()
})

it('says so when nothing was recorded, and when the record cannot be read', async () => {
  vi.mocked(readTimings).mockResolvedValueOnce({ days: [], records: [] })
  const { unmount } = show()
  fireEvent.click(screen.getByRole('button', { name: '記録を見る' }))
  expect(await screen.findByText(/この期間の記録はありません/)).toBeVisible()
  unmount()
  vi.mocked(readTimings).mockRejectedValue(new Error('blocked'))
  show()
  fireEvent.click(screen.getByRole('button', { name: '記録を見る' }))
  expect(await screen.findByText('操作時間の記録を読み取れませんでした。')).toBeVisible()
})

it('removes the record once confirmed', async () => {
  const confirm = vi.spyOn(globalThis, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  show()
  fireEvent.click(screen.getByRole('button', { name: '記録を削除' }))
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce())
  expect(clearTimings).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '記録を削除' }))
  expect(await screen.findByText('操作時間の記録を削除しました。')).toBeVisible()
})

it('says so where operations cannot be timed', () => {
  vi.mocked(canRecordTimings).mockReturnValue(false)
  show()
  expect(screen.getByRole('checkbox')).toBeDisabled()
  expect(screen.getByText('この環境では操作時間を記録できません。')).toBeVisible()
})
