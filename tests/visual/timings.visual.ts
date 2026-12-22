import { expect, test } from '@playwright/test'

import type { TimingData } from '../../src/lib/timings/record'

// The record of operation times needs IndexedDB, Event Timing and Long Animation Frames, which jsdom lacks.
test.use({ viewport: { width: 1280, height: 840 }, permissions: ['clipboard-read', 'clipboard-write'] })

test('operations are timed in a real browser, shown in the settings, and removed', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened')
  await page.getByRole('button', { name: /!42/u }).first().click()
  const changes = page.getByRole('tab', { name: '変更', exact: true })
  const discussion = page.getByRole('tab', { name: '議論' })
  await expect(changes).toBeVisible()
  await changes.click()
  await expect(page.getByRole('button', { name: '差分 · その他の操作' })).toBeVisible()
  const threads = page.locator('[data-screen-active="true"] [data-discussion-id]').first()
  await discussion.click()
  await expect(threads).toBeVisible()
  await changes.click()
  await expect(page.getByRole('button', { name: '差分 · その他の操作' })).toBeVisible()
  // A click that takes longer than the limit is kept with its parts.
  await page.evaluate(() => document.addEventListener('click', () => {
    const start = performance.now()
    while (performance.now() - start < 200);
  }, { once: true }))
  await discussion.click()
  await expect(threads).toBeVisible()

  // Within the page, as the reader goes there: loading it again would drop what is not drawn yet.
  await page.evaluate(() => { window.location.hash = '#client/settings' })
  await page.getByRole('button', { name: '記録を見る' }).click()
  const dialog = page.getByRole('dialog', { name: '操作時間の記録' })
  await expect(dialog.getByRole('region', { name: '開く操作' })).toBeVisible()
  await expect(dialog.getByText('変更タブに切り替え').first()).toBeVisible()
  await dialog.getByRole('button', { name: 'JSONをコピー' }).click()
  await expect(page.getByText('操作時間の記録をコピーしました。')).toBeVisible()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  const { days, records } = JSON.parse(text) as TimingData
  const opens = records.filter((record) => record.kind === 'open')
  expect(opens.map((record) => record.operation)).toEqual(expect.arrayContaining(['openMr', 'changes', 'discussion']))
  expect(opens.filter((record) => record.operation === 'changes').map((record) => record.kept)).toEqual([false, true])
  expect(opens.find((record) => record.operation === 'changes')?.lines).toBeGreaterThan(0)
  for (const record of opens) expect(Math.abs(record.before + record.saved + record.network + record.render - record.shown)).toBeLessThanOrEqual(3)
  const slow = records.filter((record) => record.kind === 'interaction' && record.duration >= 200)
  expect(slow).not.toHaveLength(0)
  expect(slow[0]).toMatchObject({ input: 'pointer', screen: 'mrChanges' })
  expect(days.reduce((sum, day) => sum + day.interactions, 0)).toBeGreaterThanOrEqual(5)
  // Only the names the app itself gives, durations and counts: nothing of the fixture's MR.
  for (const secret of ['!42', 'Desktop', 'platform', 'http', 'src/', '101']) expect(text.replaceAll('"http":', '')).not.toContain(`"${secret}`)

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '記録を削除' }).click()
  await page.getByRole('button', { name: '削除する' }).click()
  await expect(page.getByText('操作時間の記録を削除しました。')).toBeVisible()
})
