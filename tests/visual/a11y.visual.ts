import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

// Accessibility checks of the real client screens, backed by the development-only fixture IPC.
// axe runs in the browser, so colour contrast is measured on the rendered theme.
const screens = [
  { name: 'MR list', hash: '#client/mrs?reviewer=self&state=opened', ready: 'MR一覧の検索結果をSQLiteキャッシュから再利用する' },
  { name: 'MR description', hash: '#client/mrs?reviewer=self&state=opened&mr=101-42', ready: '説明を編集' },
  { name: 'merge dialog', hash: '#client/mrs?reviewer=self&state=opened&mr=202-87', ready: '説明を編集',
    act: (page: Page) => page.getByRole('button', { name: 'マージ…' }).click(),
    // The squash checkbox stays disabled until the project's squash setting loads, a moment after the dialog opens; axe checks
    // the disabled label's dimmed text for contrast, because it takes only input, select and textarea as a label's control.
    settled: (page: Page) => page.getByRole('checkbox', { name: 'コミットをスカッシュ' }) },
  { name: 'MR discussion', hash: '#client/mrs?reviewer=self&state=opened&mr=101-42&tab=discussion', ready: '一覧キャッシュの期限が切れたあとも' },
  { name: 'MR changes', hash: '#client/mrs?reviewer=self&state=opened&mr=101-42&tab=changes', ready: 'src/lib/review-cache.ts' },
  { name: 'projects', hash: '#client/projects', ready: 'Desktop Client' },
  { name: 'code', hash: '#client/code?projectId=101&projectName=Desktop%20Client', ready: 'README.md' },
  { name: 'settings', hash: '#client/settings', ready: 'GitLab接続' },
] as const satisfies readonly { name: string, hash: string, ready: string, act?: (page: Page) => Promise<void>, settled?: (page: Page) => Locator }[]

async function open(page: Page, hash: string, ready: string, act?: (page: Page) => Promise<void>, settled?: (page: Page) => Locator) {
  await page.clock.setFixedTime(new Date('2026-01-10T18:00:00+09:00'))
  await page.goto(`/?fixture=ready${hash}`)
  // The first screens wait for a cold dev server to bundle its dependencies.
  await expect(page.getByText(ready).first()).toBeVisible({ timeout: 30_000 })
  await act?.(page)
  // Controls disabled only while their data loads.
  if (settled) await expect(settled(page)).toBeEnabled()
  // Colours are measured once settled: a button turning enabled is otherwise caught mid-transition.
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' })
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`${theme} accessibility`, () => {
    test.use({ colorScheme: theme, viewport: { width: 1280, height: 840 } })

    for (const screen of screens) {
      test(screen.name, async ({ page }) => {
        await open(page, `${screen.hash}${screen.hash.includes('?') ? '&' : '?'}theme=${theme}`, screen.ready, 'act' in screen ? screen.act : undefined, 'settled' in screen ? screen.settled : undefined)
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
        const violations = results.violations.map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length}) ${violation.nodes.slice(0, 3).map((node) => node.target.join(' ')).join(' | ')}`)
        expect(violations).toEqual([])
      })
    }
  })
}
