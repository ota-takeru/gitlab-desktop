import { expect, test, type Page } from '@playwright/test'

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

async function open(page: Page, url: string) {
  await page.clock.setFixedTime(fixedNow)
  await page.goto(url)
  // The first visit to a screen waits for the dev server to transform its modules, which can take longer than the default 5 s.
  await expect(page.getByText('画面を読み込み中…')).toHaveCount(0, { timeout: 20_000 })
}

for (const theme of themes) {
  for (const viewport of viewports) {
    const suffix = `${theme}-${viewport.width}x${viewport.height}`

    test.describe(suffix, () => {
      test.use({ viewport, colorScheme: theme })

      // Every element with a `catalog-*` id is captured, so new catalog sections are covered automatically.
      test('UI catalog sections', async ({ page }) => {
        await open(page, `/#foundation/catalog?theme=${theme}`)
        const sections = page.locator('[id^="catalog-"]')
        await expect(sections.first()).toBeVisible({ timeout: 20_000 })
        // A section taller than the window is captured scrolled, where a sticky bar would cover its neighbours' text in a different place per run.
        const ids = await sections.evaluateAll((elements) => elements.map((element) => {
          element.querySelectorAll<HTMLElement>('*').forEach((inner) => { if (getComputedStyle(inner).position === 'sticky') inner.style.position = 'static' })
          return element.id
        }))
        for (const id of ids) {
          await expect.soft(page.locator(`#${id}`)).toHaveScreenshot(`${id.replace(/^catalog-/u, '')}-${suffix}.png`)
        }
      })

      // The real client screens, backed by the development-only fixture IPC.
      test('client MR list and detail', async ({ page }) => {
        // TEMP diagnostics for PR #89
        await page.addInitScript(() => {
          const w = window as unknown as { __log: string[] }
          w.__log = []; const t0 = performance.now(); let last = ''
          const tick = () => {
            const host = document.querySelector('main')
            const th = Array.from(document.querySelectorAll('main article')).find((a) => (a.textContent ?? '').includes('src/lib/review-cache.ts:12〜13'))
            if (host && th) {
              const tt = th.getBoundingClientRect().top
              const above = Array.from(host.querySelectorAll('article')).filter((e) => e.getBoundingClientRect().top < tt && !th.contains(e)).map((e) => Math.round(e.getBoundingClientRect().height)).join(',')
              const list = host.querySelector('[data-skip-offscreen]') ? 'skip' : ''
              const arts = Array.from(host.querySelectorAll('article')).filter((e) => e.getBoundingClientRect().top < tt && !th.contains(e))
              const prev = arts.at(-1)
              const hdr = host.querySelector<HTMLElement>('[data-sticky-header="true"]')
              const ct = hdr ? Math.max(hdr.getBoundingClientRect().bottom, host.getBoundingClientRect().top + hdr.offsetHeight) : 0
              const st = `scroll=${host.scrollTop} thread=${tt} above=${above} ${list} prevBottom=${prev ? prev.getBoundingClientRect().bottom : '-'} contentTop=${ct} hdrBottom=${hdr?.getBoundingClientRect().bottom} hostTop=${host.getBoundingClientRect().top}`
              if (st !== last) { last = st; w.__log.push(`${Math.round(performance.now() - t0)} ${st}`) }
            }
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
          document.addEventListener('focusin', (e) => { w.__log.push(`${Math.round(performance.now() - t0)} FOCUSIN ${(e.target as Element).tagName}`) }, true)
          for (const type of ['wheel', 'pointerdown', 'keydown', 'touchstart']) document.addEventListener(type, () => { w.__log.push(`${Math.round(performance.now() - t0)} ${type}`) }, true)
        })
        await open(page, `/?fixture=ready&theme=${theme}${queue}`)
        await expect(page.getByText(detailTitle).first()).toBeVisible()
        await expect.soft(page).toHaveScreenshot(`client-mr-list-${suffix}.png`)

        await open(page, `/?fixture=ready&theme=${theme}${detail}`)
        await expect(page.getByRole('tab', { name: /議論/u })).toBeVisible()
        await expect(page.getByText('一覧キャッシュの期限が切れたあとも').first()).toBeVisible()
        // The commented code arrives after the comments, and the list then puts the thread it opened at back below
        // the tabs by scrolling, a moment later; a rebuilt baseline would otherwise keep the moment in between.
        await expect(page.getByText('コードを読み込み中…')).toHaveCount(0)
        const openedThread = page.locator('main article').filter({ hasText: 'src/lib/review-cache.ts:12〜13' })
        await expect.soft.poll(async () => {
          const [tabs, thread] = await Promise.all([page.getByRole('tablist').first().boundingBox(), openedThread.boundingBox()])
          // TEMP diagnostics for PR #89
          console.log('DIAG', suffix, JSON.stringify({ tabs, thread, lists: await page.getByRole('tablist').count(), threads: await openedThread.count(), scroll: await page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => e.scrollTop > 0).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)}:${e.scrollTop}/${e.scrollHeight}/${e.clientHeight}`)), vp: page.viewportSize() }))
          return Boolean(tabs && thread && thread.y >= tabs.y + tabs.height)
        }).toBe(true)
        console.log('TIMELINE', suffix, JSON.stringify(await page.evaluate(() => (window as unknown as { __log: string[] }).__log)))
        await expect.soft(page).toHaveScreenshot(`client-mr-discussion-${suffix}.png`)

        await page.getByRole('tab', { name: '変更' }).click()
        await expect(page.getByText('src/lib/review-cache.ts').filter({ visible: true }).first()).toBeVisible()
        // The file tree shows the path before the diff body arrives; the overview ruler comes with the body.
        await expect(page.getByTestId('diff-overview-ruler')).toBeVisible()
        await expect.soft(page).toHaveScreenshot(`client-mr-changes-${suffix}.png`)

        await open(page, `/?fixture=ready&theme=${theme}#client/branches?projectId=101&projectName=platform%2Fdesktop-client`)
        await expect(page.getByText('feat/reuse-mr-cache').first()).toBeVisible()
        await expect.soft(page).toHaveScreenshot(`client-project-branches-${suffix}.png`)

        await open(page, `/?fixture=ready&theme=${theme}#client/settings`)
        await expect(page.getByRole('heading', { name: '設定' })).toBeVisible()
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
        await open(page, `/?fixture=${state}&theme=${theme}${url}`)
        // The list kept under an open MR is hidden; look only at what is shown.
        await expect(page.getByText(text, { exact: false }).filter({ visible: true }).first()).toBeVisible()
        await expect(page).toHaveScreenshot(`client-${state}-${theme}-1280x840.png`)
      })
    }
  })
}
