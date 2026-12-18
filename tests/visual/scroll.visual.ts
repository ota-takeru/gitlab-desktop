import { expect, test, type Page } from '@playwright/test'

// A short window, so the fixture's discussion scrolls.
test.use({ viewport: { width: 1280, height: 520 }, colorScheme: 'light' })

const detail = '/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened&mr=101-42'

async function openDiscussion(page: Page) {
  await page.goto(`${detail}&tab=discussion`)
  await expect(page.getByText('一覧キャッシュの期限が切れたあとも').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
}

const discussionArea = (page: Page) => page.locator('[data-scroll-area]').filter({ has: page.locator('[data-discussion-layout]') })
const headerBottom = (page: Page) => page.locator('main header').first().evaluate(header => header.getBoundingClientRect().bottom)

test('the MR header stays above the scrolling discussion', async ({ page }) => {
  await openDiscussion(page)
  const area = discussionArea(page)
  const bottom = await headerBottom(page)
  expect(bottom).toBeGreaterThan(0)
  expect(await area.evaluate(el => el.getBoundingClientRect().top)).toBe(bottom)
  await area.evaluate(el => { el.scrollTop = 100 })
  expect(await area.evaluate(el => el.scrollTop)).toBe(100)
  expect(await headerBottom(page)).toBe(bottom)
})

test('N stops an unresolved thread 8px below the header', async ({ page }) => {
  await openDiscussion(page)
  // From the top of the page, so each thread has room to come up to the header.
  await discussionArea(page).evaluate((main) => {
    main.scrollTop = 0;
    (document.activeElement as HTMLElement | null)?.blur()
  })
  await page.keyboard.press('n')
  const thread = page.locator('[data-discussion-id]:focus-within').first()
  await expect(thread).toBeVisible()
  const top = await thread.evaluate((element) => element.getBoundingClientRect().top)
  expect(top - await headerBottom(page)).toBeCloseTo(8, 0)
})

test('an entry of a list kept in view moves the list only, not the page around it', async ({ page }) => {
  // DiffOutlineList keeps its current entry in view with `container: 'nearest'`, which WebView2 has had since Chromium 140.
  await page.setContent(`<div id="page" style="height: 300px; overflow: auto">
    <div style="height: 200px"></div>
    <div id="list" style="height: 100px; overflow: auto"><div style="height: 500px"></div><div id="item" style="height: 20px"></div><div style="height: 500px"></div></div>
    <div style="height: 1000px"></div>
  </div>`)
  const scrolled = await page.evaluate(() => {
    // Passed as a variable: the DOM types of the tests do not know `container` yet.
    const options = { block: 'center', container: 'nearest' } as const
    document.getElementById('item')!.scrollIntoView(options)
    return { list: document.getElementById('list')!.scrollTop, page: document.getElementById('page')!.scrollTop }
  })
  expect(scrolled).toEqual({ list: 500 + 10 - 50, page: 0 })
})

test('a posted comment shows above the new-comment composer without moving it', async ({ page }) => {
  test.setTimeout(90_000)
  await openDiscussion(page)
  // Scrolled by the reader, to the end, where the composer is.
  await discussionArea(page).hover()
  await page.mouse.wheel(0, 20_000)
  const editor = page.locator('[data-discussion-layout] [contenteditable="true"], [data-discussion-layout] textarea').last()
  await editor.click()
  const body = 'スクロール位置の確認用コメント'
  await page.keyboard.type(body)
  // Every frame from the post until the comment has shown, the composer's distance from where it was.
  await editor.evaluate((element) => {
    const start = element.getBoundingClientRect().top
    const watch = window as unknown as { composerMoved: number }
    watch.composerMoved = 0
    const frame = () => {
      watch.composerMoved = Math.max(watch.composerMoved, Math.abs(element.getBoundingClientRect().top - start))
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  await page.keyboard.press('Control+Shift+Enter')
  await expect(page.locator('[data-discussion-id]').getByText(body)).toBeVisible({ timeout: 30_000 })
  // A late render of the refreshed threads would move it after the comment shows.
  await page.waitForTimeout(1_500)
  expect(await page.evaluate(() => (window as unknown as { composerMoved: number }).composerMoved)).toBeLessThan(2)
})
