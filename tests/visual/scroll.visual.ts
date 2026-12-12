import { expect, test, type Page } from '@playwright/test'

// Where the MR view scrolls things to, in the browser: below the sticky MR header, which is the MR screen's
// scroll padding. jsdom has no layout, so these are checked here.
// A short window, so the fixture's discussion scrolls.
test.use({ viewport: { width: 1280, height: 520 }, colorScheme: 'light' })

const detail = '/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened&mr=101-42'

async function openDiscussion(page: Page) {
  await page.goto(`${detail}&tab=discussion`)
  await expect(page.getByText('一覧キャッシュの期限が切れたあとも').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })
}

/** The bottom of the sticky MR header, where the content of the MR screen starts. */
const headerBottom = (page: Page) => page.locator('[data-sticky-header="true"]').evaluate((header) => header.getBoundingClientRect().bottom)

test('the MR screen keeps what is scrolled to below its sticky header', async ({ page }) => {
  await openDiscussion(page)
  const { header, padding } = await page.locator('main').evaluate((main) => ({
    header: main.querySelector<HTMLElement>('[data-sticky-header="true"]')!.offsetHeight,
    padding: Number.parseFloat(getComputedStyle(main).scrollPaddingTop),
  }))
  expect(header).toBeGreaterThan(0)
  expect(padding).toBe(header)
})

test('N stops an unresolved thread 8px below the sticky header', async ({ page }) => {
  await openDiscussion(page)
  // From the top of the page, so each thread has room to come up to the header.
  await page.locator('main').evaluate((main) => {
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
