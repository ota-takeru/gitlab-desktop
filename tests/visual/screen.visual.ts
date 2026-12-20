import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 960, height: 640 }, reducedMotion: 'reduce' })

test('keeps the discussion position while the diff scrolls on both axes', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=dark#client/mrs?reviewer=self&state=opened&mr=101-42&tab=discussion')
  const discussion = page.getByRole('tab', { name: /議論/ })
  await expect(discussion).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: '最小化' })).toHaveCount(0)
  const area = page.locator('[data-scroll-area]:visible').filter({ has: page.locator('[data-discussion-layout]') })
  // The first unread thread and the latest one can open at opposite ends of the list.
  await expect(area.locator('[data-discussion-id]').last()).toBeVisible()
  const firstPiece = area.locator('[data-window-piece]:not([data-empty])').first()
  await expect.poll(() => firstPiece.evaluate(el => {
    const css = getComputedStyle(el)
    return css.containIntrinsicHeight === 'auto ' + el.getAttribute('data-estimate') + 'px'
  })).toBe(true)
  await area.hover()
  const { atStart, before } = await area.evaluate(el => ({ atStart: el.scrollTop < (el.scrollHeight - el.clientHeight) / 2, before: el.scrollTop }))
  await page.mouse.wheel(0, atStart ? 360 : -360)
  // The opening offset can already be more than 200px from both ends before Edge delivers the wheel event.
  await expect.poll(() => area.evaluate(el => el.scrollTop)).toBe(before + (atStart ? 360 : -360))
  await expect.poll(() => area.evaluate(el => Math.min(el.scrollTop, el.scrollHeight - el.scrollTop - el.clientHeight))).toBeGreaterThan(200)
  const position = await area.evaluate(el => el.scrollTop)
  const top = await discussion.evaluate(el => el.getBoundingClientRect().top)
  await page.getByRole('tab', { name: '変更' }).click()
  await page.getByRole('button', { name: '差分を最大表示' }).click()
  await expect(page.locator('[data-maximized]')).toBeVisible()
  await expect(discussion).toBeHidden()
  await page.getByRole('button', { name: '長い行を折り返す' }).click()
  const body = page.locator('[data-diff-body]:visible')
  await expect.poll(() => body.evaluate(el => {
    el.scrollTo(32, 64)
    return [el.scrollLeft, el.scrollTop]
  })).toEqual([32, 64])
  await page.keyboard.press('Escape')
  await discussion.click()
  await expect.poll(() => area.evaluate(el => el.scrollTop)).toBe(position)
  expect(await discussion.evaluate(el => el.getBoundingClientRect().top)).toBe(top)
})

test('focus follows the current MR, its originating row and the search command', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened')
  const row = page.locator('[data-state="active"] [data-mr-id="101-42"]').first()
  await row.click({ timeout: 30_000 })
  await expect(page.locator('main[data-state="active"] h1').first()).toBeFocused({ timeout: 30_000 })
  await page.keyboard.press('Escape')
  await expect(row.locator(':focus').or(row.and(page.locator(':focus')))).toHaveCount(1)
  await page.keyboard.press('Control+k')
  await expect(page.locator('[data-search-target]:focus')).toHaveCount(1)
  await expect(page.locator('[data-state="entering"]')).toHaveCount(0)
})
