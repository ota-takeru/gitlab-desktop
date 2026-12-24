import { expect, test, type Page } from '@playwright/test'

// Screenshots of actual React/Tauri front-end views using development-only
// fixture IPC. Nothing is sent to a GitLab server.
test.use({ viewport: { width: 1280, height: 840 }, colorScheme: 'light' })

const root = '/?fixture=ready&theme=light'
const mr = '#client/mrs?reviewer=self&state=opened&mr=101-42'

/** At this width these settings are in the file heading's "…" menu, which stays open after one is changed. */
async function toggleSetting(page: Page, name: 'Blame' | 'Markdownプレビュー') {
  await page.getByRole('button', { name: '差分 · その他の操作' }).click()
  await page.getByRole('menuitemcheckbox', { name }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
}

test('preview README on project overview', async ({ page }, testInfo) => {
  await page.goto(`${root}#client/projects`)
  // A project row is named by what it shows: the name, then the path below it.
  const project = page.getByRole('button', { name: /^Desktop Client .*platform\/desktop-client/u })
  await expect(project).toBeVisible()
  await project.click()
  await expect(page.getByRole('tab', { name: '概要' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('heading', { name: 'README.md' })).toBeVisible()
  await expect(page.getByText('主な機能')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('01-project-readme.png'), animations: 'disabled' })
})

test('preview diff timeline, Blame and associated MR', async ({ page }, testInfo) => {
  await page.goto(`${root}${mr}`)
  await page.getByRole('tab', { name: '変更' }).click()
  await expect(page.getByRole('button', { name: '差分 · その他の操作' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('02-commit-timeline.png'), animations: 'disabled' })
  await toggleSetting(page, 'Blame')
  const gutter = page.locator('[data-blame-cell][data-side="new"]').getByRole('button', { name: /のBlame: b7c2e810/ }).first()
  await expect(gutter).toBeVisible()
  await gutter.click()
  await expect(page.getByRole('region', { name: '4〜5行目の経緯' })).toContainText('このMR')
  // The code stays in view beside the origin of a removed line, which came with an earlier MR.
  const removed = page.locator('[data-blame-cell][data-side="old"]').getByRole('button', { name: /のBlame: ba5e/ }).first()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('region', { name: /行目の経緯$/ })).toHaveCount(0)
  await removed.scrollIntoViewIfNeeded()
  const top = (await removed.boundingBox())!.y
  await removed.click()
  const origin = page.getByRole('region', { name: '変更前の4行目の経緯' })
  await expect(origin.getByRole('button', { name: /^!31 / })).toBeVisible()
  await expect(origin.getByRole('heading', { name: 'それより前' })).toBeVisible()
  expect((await removed.boundingBox())!.y).toBe(top)
  const code = (await page.locator('[data-diff-body]:visible').boundingBox())!
  expect((await origin.boundingBox())!.x).toBeGreaterThanOrEqual(code.x + code.width)
  await page.screenshot({ path: testInfo.outputPath('03-blame-related-mr.png'), animations: 'disabled' })

  // Long lines scroll under Blame and the line numbers, which stay beside each other.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '長い行を折り返す' }).click()
  const body = page.locator('[data-diff-body]:visible')
  await expect.poll(() => body.evaluate(el => {
    el.scrollLeft = 96
    return el.scrollLeft
  })).toBe(96)
  const left = (await body.boundingBox())!.x
  expect((await body.locator('[data-blame-cell]').first().boundingBox())!.x).toBe(left)
  expect((await body.locator('[data-diff-gutter]').first().boundingBox())!.x).toBe(left + 72)
})

test('a line number shows the origin of its line without Blame', async ({ page }, testInfo) => {
  await page.goto(`${root}${mr}&tab=changes`)
  const origin = page.getByRole('region', { name: '変更前の4行目の経緯' })
  const number = page.getByRole('button', { name: '変更前の4行目の経緯' })
  const top = (await number.boundingBox())!.y
  await number.click()
  await expect(origin.getByRole('button', { name: /^!31 / })).toBeVisible()
  await expect(number).toHaveAttribute('data-marked', 'true')
  expect((await number.boundingBox())!.y).toBe(top)
  await page.screenshot({ path: testInfo.outputPath('03-origin-from-number.png'), animations: 'disabled' })
  await page.keyboard.press('Escape')
  await expect(origin).toHaveCount(0)

  // From the keyboard, the origin takes the focus and gives it back to the line.
  await page.locator('[data-diff-body]:visible [data-diff-row]').nth(3).locator('[data-diff-code]').click()
  await page.keyboard.press('b')
  await expect(origin).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-diff-body]:visible [data-diff-row]').nth(3)).toBeFocused()
})

test('the origin of lines opens its merge request and takes the width it is given', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 840 })
  await page.goto(`${root}${mr}&tab=changes`)
  const origin = page.getByRole('region', { name: '変更前の4行目の経緯' })
  const code = page.locator('[data-diff-body]:visible')
  const open = () => page.getByRole('button', { name: '変更前の4行目の経緯' }).click()
  const width = async () => (await origin.boundingBox())!.width
  await open()
  // The merge request that brought the change names it, not the later ones that released it.
  const name = origin.getByRole('button', { name: /^!31 / })
  await expect(name).toBeVisible()
  await expect(origin.getByText(/リリースする/)).toHaveCount(0)
  await origin.getByRole('button', { name: 'このコミットを含むほかのMR（2件）' }).click()
  await expect(origin.getByText(/リリースする/)).toHaveCount(2)

  // Its left edge follows the pointer.
  expect(await width()).toBe(340)
  const handle = origin.getByRole('separator', { name: '経緯の幅' })
  const drag = async (by: number) => {
    const edge = (await handle.boundingBox())!
    await page.mouse.move(edge.x + edge.width / 2, edge.y + 200)
    await page.mouse.down()
    await page.mouse.move(edge.x + edge.width / 2 + by, edge.y + 200, { steps: 4 })
    await page.mouse.up()
  }
  await drag(-100)
  expect(await width()).toBe(440)
  await page.screenshot({ path: testInfo.outputPath('03-origin-wide.png'), animations: 'disabled' })
  // The code and its overview ruler keep 500px, and from there the edge comes back at once.
  await drag(-700)
  expect((await origin.boundingBox())!.x - (await code.boundingBox())!.x).toBe(500)
  const widest = await width()
  await drag(50)
  expect(await width()).toBe(widest - 50)

  await page.reload()
  await open()
  expect(await width()).toBe(widest - 50)
  await name.click()
  await expect.poll(() => new URL(page.url()).hash).toContain('mr=101-31')
})

test('preview rendered Markdown file and source switch', async ({ page }, testInfo) => {
  await page.goto(`${root}#client/code?projectId=101&projectName=Desktop%20Client`)
  await page.getByRole('button', { name: 'README.md' }).click()
  await expect(page.getByRole('button', { name: 'Markdownのソースを表示' })).toBeVisible()
  await expect(page.getByText('主な機能')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('04-markdown-rendered.png'), animations: 'disabled' })
  await page.getByRole('button', { name: 'Markdownのソースを表示' }).click()
  await expect(page.getByTestId('file-line').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('05-markdown-source.png'), animations: 'disabled' })
})

test('preview Blame inside both sides of a split diff', async ({ page }, testInfo) => {
  await page.goto(`${root}${mr}`)
  await page.getByRole('tab', { name: '変更' }).click()
  await toggleSetting(page, 'Blame')
  await page.getByRole('button', { name: '左右に並べて比較' }).click()
  const rows = page.getByTestId('diff-split-row')
  await expect(rows.first()).toBeVisible()
  const cells = rows.first().locator('[data-blame-cell]')
  await expect(cells).toHaveCount(2)
  await expect(cells.first()).toHaveCSS('width', '72px')
  await expect(cells.last()).toHaveCSS('width', '72px')
  // The author, then the date on the next line of the same commit.
  await expect(cells).toHaveText(['佐藤 健', '佐藤 健'])
  await expect(rows.nth(1).locator('[data-blame-cell]').first()).toHaveText(/7\/14$/)
  await page.screenshot({ path: testInfo.outputPath('06-blame-split.png'), animations: 'disabled' })
  await page.getByRole('button', { name: '長い行を折り返す' }).click()
  const body = page.locator('[data-diff-body]:visible')
  await expect.poll(() => body.evaluate(el => {
    el.scrollLeft = 32
    return el.scrollLeft
  })).toBe(32)
  await expect(cells.last()).toHaveCSS('width', '72px')
})

test('preview Markdown review diff with rendered, colored changed text only', async ({ page }, testInfo) => {
  await page.goto(`${root}#client/mrs?reviewer=self&state=opened&mr=101-37`)
  await page.getByRole('tab', { name: '変更' }).click()
  await page.getByRole('button', { name: /docs\/review-guide\.md/ }).first().click()

  const preview = page.getByRole('region', { name: 'Markdown差分プレビュー' })
  await expect(preview).toBeVisible()
  await expect(preview.getByRole('heading', { name: 'Fast review' })).toBeVisible()
  await expect(preview.getByText('Review only')).toBeVisible()
  await expect(preview.getByText('Manual review')).toBeVisible()
  await expect(preview.getByText('Unrelated background')).toHaveCount(0)
  await expect(preview.locator('[data-change="add"]').first()).toBeVisible()
  await expect(preview.locator('[data-change="remove"]').first()).toBeVisible()
  await expect(page.getByRole('button', { name: '差分', exact: true })).toHaveAttribute('aria-pressed', 'true')
  // The bands reach both edges of the view and touch each other, and the line numbers stay beside the text.
  const view = (await preview.boundingBox())!
  const removed = (await preview.locator('[data-change="remove"]').first().boundingBox())!
  const added = (await preview.locator('[data-change="add"]').first().boundingBox())!
  expect([removed.x, removed.width]).toEqual([view.x, view.width])
  expect(added.y).toBe(removed.y + removed.height)
  const text = (await preview.getByRole('heading', { name: 'Fast review' }).boundingBox())!
  // The heading and the list item after it changed with only a blank line between them, so they are one change.
  const lines = (await preview.getByText('L3–5', { exact: true }).last().boundingBox())!
  expect(lines.x).toBeGreaterThanOrEqual(text.x + text.width)
  await page.screenshot({ path: testInfo.outputPath('07-markdown-review-diff.png'), animations: 'disabled' })

  await toggleSetting(page, 'Blame')
  const blame = (await preview.locator('[data-blame-action]').first().boundingBox())!
  const heading = (await preview.getByRole('heading', { name: 'Manual review' }).boundingBox())!
  expect(blame.x).toBeGreaterThanOrEqual(heading.x + heading.width)
  await expect(preview.locator('[data-blame-action]').first()).toHaveText('中村 涼')
  await page.screenshot({ path: testInfo.outputPath('07b-markdown-review-diff-blame.png'), animations: 'disabled' })

  await toggleSetting(page, 'Markdownプレビュー')
  await expect(page.getByTestId('diff-line').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Markdown差分プレビュー' })).toHaveCount(0)
})

test('preview full-file Markdown annotations and keep the viewed diff section', async ({ page }, testInfo) => {
  await page.goto(`${root}#client/mrs?reviewer=self&state=opened&mr=101-37`)
  await page.getByRole('tab', { name: '変更' }).click()
  await page.getByRole('button', { name: /docs\/review-guide\.md/ }).first().click()
  const changeOnly = page.getByRole('region', { name: 'Markdown差分プレビュー' })
  await expect(changeOnly).toBeVisible()
  await changeOnly.getByRole('region', { name: '変更ブロック2' }).scrollIntoViewIfNeeded()

  await page.getByRole('button', { name: 'ファイル全体' }).click()
  const full = page.getByLabel('Markdownプレビュー')
  await expect(full).toBeVisible()
  await expect(full.getByText('Unrelated background')).toBeVisible()
  // A change fills the width of the view here too, its added side right under the removed one.
  const view = (await full.boundingBox())!
  const removed = (await full.locator('[data-change="remove"]').first().boundingBox())!
  const added = (await full.locator('[data-change="add"]').first().boundingBox())!
  expect([removed.x, removed.width]).toEqual([view.x, view.width])
  expect(added.y).toBe(removed.y + removed.height)
  await page.screenshot({ path: testInfo.outputPath('08-markdown-full-file-highlights.png'), animations: 'disabled' })

  await page.getByRole('button', { name: 'Markdownのソースを表示' }).click()
  await expect(page.getByTestId('file-line').filter({ hasText: 'Fast review' })).toHaveAttribute('data-change', 'add')
  await expect(page.getByTestId('file-deletion').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('09-markdown-full-file-source-highlights.png'), animations: 'disabled' })

  await page.getByRole('button', { name: '差分', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Markdown差分プレビュー' })).toBeVisible()
})

test('preview Blame in rendered Markdown full-file view and its source rows', async ({ page }, testInfo) => {
  await page.goto(`${root}#client/mrs?reviewer=self&state=opened&mr=101-37`)
  await page.getByRole('tab', { name: '変更' }).click()
  await page.getByRole('button', { name: /docs\/review-guide\.md/ }).first().click()
  await page.getByRole('button', { name: 'ファイル全体' }).click()
  await toggleSetting(page, 'Blame')

  const markdown = page.getByLabel('Markdownプレビュー')
  await expect(markdown).toBeVisible()
  await expect(markdown.locator('[data-review-blame-line]').first()).toBeVisible()
  // The blame of removed text is in line with that of the blocks around it.
  const blames = markdown.locator('[data-blame-action]')
  await expect(markdown.locator('[data-change="remove"] [data-blame-action]').first()).toBeVisible()
  expect(new Set(await blames.evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().left))).size).toBe(1)
  const attribution = markdown.getByRole('button', { name: /1行目のBlame:/u })
  await expect(attribution).toBeVisible()
  await expect(markdown.locator('[data-review-blame-line]').first().locator(':scope > :last-child')).toHaveCSS('width', '72px')
  await attribution.click()
  await expect(page.getByRole('region', { name: /行目の経緯$/ })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('10-full-file-markdown-blame.png'), animations: 'disabled' })

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Markdownのソースを表示' }).click()
  const source = page.getByTestId('file-line').first()
  await expect(source.locator('[data-blame-cell]')).toHaveCSS('width', '72px')
  await expect(source.getByRole('button', { name: /1行目のBlame:/u })).toBeVisible()
  // Each removed line is level with its blame, and in line with the file's code.
  const removed = page.getByTestId('file-deletion').first()
  const removedBlame = page.locator('[data-side="old"][data-blame-cell]').first()
  await expect(removedBlame.getByRole('button')).toBeVisible()
  expect((await removedBlame.boundingBox())!.y).toBe((await removed.locator('pre').first().boundingBox())!.y)
  expect((await removed.locator('> :first-child').boundingBox())!.width).toBeLessThan(80)
  await page.screenshot({ path: testInfo.outputPath('11-full-file-source-blame.png'), animations: 'disabled' })
  await toggleSetting(page, 'Blame')
  await expect(page.getByRole('button', { name: 'Markdownをレンダリング' })).toBeVisible()
  await expect(source.locator('[data-blame-cell]')).toHaveCount(0)
  await toggleSetting(page, 'Blame')
  await expect(source.locator('[data-blame-cell]')).toBeVisible()
})
