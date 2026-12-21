import { expect, test } from '@playwright/test'

test('rapid MR tab navigation keeps the last screen usable while requests are delayed', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened')
  const rows = page.locator('[data-state="active"] [data-mr-id]')
  await expect(rows.first()).toBeVisible({ timeout: 30_000 })

  // Wrap the fixture IPC at the same boundary as the native queue. Keep cache reads immediate.
  await page.evaluate(() => {
    const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: (command: string, args?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__
    const invoke = internals.invoke.bind(internals)
    const stats = { pending: 0, peak: 0, rejected: 0, delayed: 0, cancelled: 0, started: Date.now() }
    const waiting = new Map<string, () => void>()
    Object.assign(window, { tabQueueStats: stats })
    internals.invoke = async (command, args) => {
      if (command === 'cancel_gitlab_request') {
        const cancel = waiting.get(String((args as { requestId: string }).requestId))
        cancel?.()
        return null
      }
      const input = (args as { input?: { mode?: string; requestId?: string } } | undefined)?.input
      if (command !== 'query_gitlab' || input?.mode !== 'network') return invoke(command, args)
      if (stats.pending >= 16) {
        stats.rejected++
        throw { code: 'QUEUE_BUSY', message: '処理待ちが多すぎます。少し待って再試行してください。', messageKey: 'native.queue.busyRetry' }
      }
      stats.pending++
      stats.delayed++
      stats.peak = Math.max(stats.peak, stats.pending)
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => { waiting.delete(String(input.requestId)); resolve() }, 1500)
          waiting.set(String(input.requestId), () => {
            clearTimeout(timer)
            waiting.delete(String(input.requestId))
            stats.cancelled++
            reject({ code: 'CANCELLED', message: 'キャンセルされました。' })
          })
        })
        return await invoke(command, args)
      } finally {
        stats.pending--
      }
    }
  })

  // Return to the list immediately, leaving each MR's reads in flight.
  const ids = await rows.evaluateAll(elements => elements.slice(0, 7).map(el => el.getAttribute('data-mr-id')!))
  const titles = await Promise.all(ids.map(id => page.locator(`[data-state="active"] [data-mr-id="${id}"]`).getByRole('heading').innerText()))
  // New tabs are inserted at the start of the sidebar.
  const lastTitle = titles[0]
  expect(ids.length).toBeGreaterThanOrEqual(5)
  for (const [index, id] of ids.entries()) {
    await page.locator(`[data-state="active"] [data-mr-id="${id}"]`).click()
    await expect(page.locator('[data-state="active"] h1').first()).toContainText(titles[index])
    await page.keyboard.press('Escape')
    await expect(rows.first()).toBeVisible()
  }
  const tabs = page.getByRole('list', { name: '開いているMR' }).locator('[aria-description][aria-label]')
  await expect(tabs).toHaveCount(ids.length)
  for (let round = 0; round < 4; round++) {
    for (let index = 0; index < ids.length; index++) {
      await tabs.nth(index).click()
      await expect(tabs.nth(index)).toHaveAttribute('aria-current', 'page')
    }
  }
  const heading = page.locator('[data-state="active"] h1').first()
  await expect(heading).toBeVisible()
  await expect(heading).toContainText(lastTitle)
  await expect.poll(() => page.evaluate(() => (window as unknown as { tabQueueStats: { pending: number } }).tabQueueStats.pending)).toBe(0)
  await expect(heading).toBeVisible()
  const stats = await page.evaluate(() => {
    const stats = (window as unknown as { tabQueueStats: { peak: number; rejected: number; delayed: number; cancelled: number; started: number } }).tabQueueStats
    return { ...stats, elapsedMs: Date.now() - stats.started }
  })
  console.log('Delayed MR navigation:', JSON.stringify(stats))
  expect(stats.delayed).toBeGreaterThan(0)
  expect(stats.cancelled).toBeGreaterThan(0)
  expect(stats.rejected).toBe(0)
  await expect(page.getByText('処理待ちが多すぎます。少し待って再試行してください。')).toHaveCount(0)
  await expect(heading).toContainText(lastTitle)
})
