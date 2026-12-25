import { expect, test, type Locator, type Page } from '@playwright/test'

const themes = ['light', 'dark'] as const
const viewports = [
  { width: 960, height: 640 },
  { width: 1280, height: 840 },
] as const

// Relative times in the samples and fixtures are computed from the current clock.
const fixedNow = new Date('2026-01-10T18:00:00+09:00')

const queue = '#client/mrs?reviewer=self&state=opened'
const detail = `${queue}&mr=101-42&tab=discussion`
const detailTitle = 'MR一覧の検索結果をSQLiteキャッシュから再利用する'

// `ready` is what shows once the page has drawn: before React draws, the page is blank, so waiting for a loading text to be gone passes at once.
async function open(page: Page, url: string, ready: (page: Page) => Locator) {
  await page.clock.setFixedTime(fixedNow)
  await page.goto(url)
  // The first visit to a screen waits for the dev server to transform its modules, which can take longer than the default 5 s.
  await expect(ready(page)).toBeVisible({ timeout: 30_000 })
}

for (const theme of themes) {
  for (const viewport of viewports) {
    const suffix = `${theme}-${viewport.width}x${viewport.height}`

    test.describe(suffix, () => {
      test.use({ viewport, colorScheme: theme })

      // Every element with a `catalog-*` id is captured, so new catalog sections are covered automatically.
      test('UI catalog sections', async ({ page }) => {
        // A single test captures every section, including the controls added in stage 7.
        test.slow()
        const sections = page.locator('[id^="catalog-"]')
        await open(page, `/#foundation/catalog?theme=${theme}`, () => sections.first())
        // A section taller than the window is captured scrolled, where a sticky bar would cover its neighbours' text in a different place per run.
        const ids = await sections.evaluateAll((elements) => elements.map((element) => {
          element.querySelectorAll<HTMLElement>('*').forEach((inner) => { if (getComputedStyle(inner).position === 'sticky') inner.style.position = 'static' })
          return element.id
        }))
        // A video is read after the page has drawn: it then shows its first frame, or a note in its place when it cannot be played.
        await expect.poll(() => page.locator('[id^="catalog-"] video').evaluateAll((videos) => videos.every((video) => (video as HTMLVideoElement).readyState >= HTMLMediaElement.HAVE_CURRENT_DATA))).toBe(true)
        for (const id of ids) {
          // The browser draws a video or a frame only once it has been in the window. Without this, a section taller than
          // the window is captured with them blank or filled, depending on how busy the machine is.
          for (const media of await page.locator(`#${id}`).locator('video, iframe').all()) {
            await media.scrollIntoViewIfNeeded()
            await page.screenshot()
          }
          await expect.soft(page.locator(`#${id}`)).toHaveScreenshot(`${id.replace(/^catalog-/u, '')}-${suffix}.png`)
        }
      })

      // The user's own Draft: its next step is the button that stands out, and the title is edited in the header.
      test('client own Draft', async ({ page }) => {
        await open(page, `/?fixture=ready&theme=${theme}#client/mrs?involved=self&state=opened&mr=202-91`, (p) => p.getByRole('button', { name: '説明を編集' }))
        await expect(page.getByRole('button', { name: 'Readyにする' }).first()).toBeVisible()
        await page.getByRole('button', { name: 'タイトルを編集' }).click()
        await expect(page.getByRole('textbox', { name: 'タイトル', exact: true })).toBeFocused()
        await expect.soft(page).toHaveScreenshot(`client-own-draft-${suffix}.png`)
      })

      // The merge dialog: once with the options of a merge that can be sent, once with what stops it.
      test('client merge dialog', async ({ page }) => {
        await open(page, `/?fixture=ready&theme=${theme}#client/mrs?involved=self&state=opened&mr=202-91`, (p) => p.getByRole('button', { name: '説明を編集' }))
        await page.getByRole('button', { name: 'Readyにする' }).first().click()
        // The notice of the change goes by itself; the merge follows GitLab's check of the MR.
        await expect(page.getByRole('button', { name: 'マージできます' })).toBeVisible({ timeout: 15_000 })
        await expect(page.getByText('Readyにしました')).toHaveCount(0)
        await page.getByRole('button', { name: 'マージ…' }).click()
        await expect(page.getByRole('checkbox', { name: 'コミットをスカッシュ' })).toBeEnabled()
        await expect.soft(page).toHaveScreenshot(`client-merge-dialog-${suffix}.png`)

        await open(page, `/?fixture=ready&theme=${theme}#client/mrs?reviewer=self&state=opened&mr=101-39`, (p) => p.getByRole('button', { name: 'マージ…' }))
        await page.getByRole('button', { name: 'マージ…' }).click()
        await expect(page.getByRole('dialog').getByRole('button', { name: '議論へ移動' })).toBeVisible()
        await expect(page.getByRole('dialog').getByText('確認中です')).toHaveCount(0)
        await expect.soft(page.getByRole('dialog')).toHaveScreenshot(`client-merge-dialog-blocked-${suffix}.png`)
      })

      // The real client screens, backed by the development-only fixture IPC.
      test('client MR opened for the first time', async ({ page }) => {
        // It starts at its description, with the threads below it.
        await open(page, `/?fixture=ready&theme=${theme}${queue}&mr=101-42`, (p) => p.getByRole('button', { name: '説明を編集' }))
        await expect(page.getByText('一覧キャッシュの期限が切れたあとも').first()).toBeVisible()
        await expect(page.getByText('コードを読み込み中…')).toHaveCount(0)
        await expect.soft(page).toHaveScreenshot(`client-mr-description-${suffix}.png`)
        // Further down, the description is pulled down over the threads.
        await page.locator('[data-scroll-area]:visible').filter({ has: page.locator('[data-discussion-layout]') }).hover()
        await page.mouse.wheel(0, 600)
        await page.getByRole('button', { name: '説明', exact: true }).click()
        await expect(page.getByRole('complementary', { name: 'MRの説明' })).toBeInViewport({ ratio: 1 })
        await page.mouse.move(0, 0)
        await expect(page.getByRole('tooltip')).toHaveCount(0)
        await expect.soft(page).toHaveScreenshot(`client-mr-description-sheet-${suffix}.png`)
      })

      test('client MR list and detail', async ({ page }) => {
        await open(page, `/?fixture=ready&theme=${theme}${queue}`, (p) => p.getByText(detailTitle).first())
        await expect.soft(page).toHaveScreenshot(`client-mr-list-${suffix}.png`)

        await open(page, `/?fixture=ready&theme=${theme}${detail}`, (p) => p.getByRole('tab', { name: /議論/u }))
        await expect(page.getByText('一覧キャッシュの期限が切れたあとも').first()).toBeVisible()
        // The commented code arrives after the comments, and the list then puts the thread it opened at back below
        // the tabs by scrolling, a moment later; a rebuilt baseline would otherwise keep the moment in between.
        await expect(page.getByText('コードを読み込み中…')).toHaveCount(0)
        const openedThread = page.locator('main article').filter({ hasText: 'src/lib/review-cache.ts:12〜13' })
        await expect.poll(async () => {
          const [tabs, thread] = await Promise.all([page.getByRole('tablist').first().boundingBox(), openedThread.boundingBox()])
          return Boolean(tabs && thread && thread.y >= tabs.y + tabs.height)
        }).toBe(true)
        await expect.soft(page).toHaveScreenshot(`client-mr-discussion-${suffix}.png`)

        await page.getByRole('tab', { name: '変更' }).click()
        await expect(page.getByText('src/lib/review-cache.ts').filter({ visible: true }).first()).toBeVisible()
        // The file tree shows the path before the diff body arrives; the overview ruler comes with the body.
        await expect(page.getByTestId('diff-overview-ruler')).toBeVisible()
        await expect.soft(page).toHaveScreenshot(`client-mr-changes-${suffix}.png`)

        await open(page, `/?fixture=ready&theme=${theme}#client/branches?projectId=101&projectName=platform%2Fdesktop-client`, (p) => p.locator('[data-screen-active="true"]').getByText('feat/reuse-mr-cache').filter({ visible: true }).first())
        await expect.soft(page).toHaveScreenshot(`client-project-branches-${suffix}.png`)

        await open(page, `/?fixture=ready&theme=${theme}#client/settings`, (p) => p.getByRole('heading', { name: '設定' }))
        await expect.soft(page).toHaveScreenshot(`client-settings-${suffix}.png`)
      })
    })
  }
}

// Fetch states are layout-independent enough to capture at the normal size only.
const states = [
  { state: 'loading', url: detail, text: 'MRを読み込み中…' },
  { state: 'error', url: detail, text: '接続を確認してから再試行してください。' },
  { state: 'empty', url: queue, text: '条件に一致するMRがありません' },
  { state: 'stale', url: detail, text: '保存済みの議論を表示中です。' },
] as const

for (const theme of themes) {
  test.describe(`${theme} fetch states`, () => {
    test.use({ viewport: viewports[1], colorScheme: theme })

    for (const { state, url, text } of states) {
      test(`client ${state}`, async ({ page }) => {
        // The list kept under an open MR is hidden; look only at what is shown.
        await open(page, `/?fixture=${state}&theme=${theme}${url}`, (p) => p.getByText(text, { exact: false }).filter({ visible: true }).first())
        if (state === 'stale') {
          // The reactions warning arrives separately. Show both warnings instead of capturing a moving unread anchor.
          await expect(page.getByText('保存済みのリアクションを表示中です。', { exact: false }).first()).toBeVisible()
          const area = page.locator('[data-scroll-area]:visible').filter({ has: page.locator('[data-discussion-layout]') })
          await expect(area.locator('[data-discussion-id]').first()).toBeVisible()
          await area.hover()
          await page.mouse.wheel(0, -10000)
          await expect.poll(() => area.evaluate(el => el.scrollTop)).toBe(0)
          await expect(area.getByText(text, { exact: false }).first()).toBeInViewport()
          // One warning speaks for the reactions of the comments and of the description.
          await expect(page.getByText('保存済みのリアクションを表示中です。', { exact: false })).toHaveCount(1)
        }
        await expect(page).toHaveScreenshot(`client-${state}-${theme}-1280x840.png`)
      })
    }
  })
}
