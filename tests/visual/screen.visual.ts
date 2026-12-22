import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 960, height: 640 }, reducedMotion: 'reduce' })

test('the comparison shares the counts row and leaves the full strip for commits after resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened&mr=101-42&tab=changes')
  const viewer = page.locator('[data-diff-viewer]:visible')
  const comparison = viewer.getByText(/ターゲット .*→ 最新/)
  await expect(comparison).toBeVisible({ timeout: 30_000 })
  const strip = page.getByRole('toolbar', { name: '比較対象' })
  await expect(strip).toBeVisible()
  // Checked while the heading is wide: narrower, the layout buttons are in its menu.
  await expect(viewer.getByRole('button', { name: '統合表示' })).toHaveCSS('box-shadow', 'none')
  await page.setViewportSize({ width: 960, height: 640 })
  await expect.poll(() => strip.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  await expect(page.getByRole('button', { name: /コミットの帯を/ })).toHaveCount(0)
  const counts = viewer.getByText('2ファイル変更', { exact: true })
  const middle = (el: Element) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2
  expect(await comparison.evaluate(middle)).toBeCloseTo(await counts.evaluate(middle), 0)
})

test('a short Changes tab keeps the file panes aligned at the end of the diff', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened&mr=101-42&tab=changes')
  const body = page.locator('[data-diff-body]:visible')
  await expect(body).toBeVisible({ timeout: 30_000 })
  const viewer = page.locator('[data-diff-viewer]:visible')
  const tree = viewer.locator('nav:visible').first()
  const fileSearch = tree.locator('input')
  const search = viewer.getByRole('textbox', { name: '差分内を検索' })
  const top = await search.evaluate(el => el.getBoundingClientRect().top)
  // The tree's one row of controls is level with the file heading, whose first button hides the tree.
  const middle = (el: Element) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2
  expect(await fileSearch.evaluate(middle)).toBeCloseTo(await viewer.getByRole('button', { name: 'ファイルツリーを隠す' }).evaluate(middle), 0)
  expect(await tree.evaluate(el => el.getBoundingClientRect().right)).toBe(await body.evaluate(el => el.getBoundingClientRect().left))
  await expect(body).toBeInViewport({ ratio: 1 })
  await body.hover()
  await page.mouse.wheel(0, 3000)
  await expect.poll(() => body.evaluate(el => el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1)).toBe(true)
  await page.mouse.wheel(0, 300)
  await expect(body).toBeInViewport({ ratio: 1 })
  expect(await search.evaluate(el => el.getBoundingClientRect().top)).toBe(top)
  expect(await viewer.evaluate(el => !!el.closest('[data-scroll-area]'))).toBe(false)
})

test('resizing the file tree keeps the divider attached and the compact menu usable', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=dark#client/mrs?reviewer=self&state=opened&mr=101-42&tab=changes')
  const viewer = page.locator('[data-diff-viewer]:visible')
  const handle = viewer.getByRole('separator', { name: 'ファイル一覧の幅' })
  await expect(handle).toBeVisible({ timeout: 30_000 })
  const tree = viewer.locator('nav:visible').first()
  const width = await tree.evaluate(el => el.clientWidth)
  await handle.press('ArrowRight')
  await expect.poll(() => tree.evaluate(el => el.clientWidth)).toBeGreaterThan(width)
  const body = viewer.locator('[data-diff-body]')
  expect(await tree.evaluate(el => el.getBoundingClientRect().right)).toBe(await body.evaluate(el => el.getBoundingClientRect().left))
  await viewer.getByRole('button', { name: /その他の操作/ }).click()
  await page.getByRole('menuitemradio', { name: '左右に並べて比較' }).click()
  await expect(viewer).toHaveAttribute('data-layout', 'split')
  await expect(body).toBeInViewport({ ratio: 1 })
})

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
