import { chromium, type FullConfig } from '@playwright/test'

// The dev server compiles each module on its first request, which made the first test of a run miss its 5 s waits on CI.
// Opening the client and the catalog once here, before any test, leaves those modules compiled for the tests.
export default async function warmup(config: FullConfig) {
  const { baseURL, channel, locale, timezoneId } = config.projects[0].use
  const browser = await chromium.launch({ channel })
  try {
    // The tests' locale: in the runner's own language the tab it waits for has another name.
    const page = await browser.newPage({ baseURL, locale, timezoneId })
    page.setDefaultTimeout(180_000)
    await page.goto('/?fixture=ready#client/mrs?reviewer=self&state=opened&mr=101-42&tab=discussion')
    await page.getByRole('tab', { name: /議論/u }).waitFor()
    await page.goto('/#foundation/catalog')
    await page.locator('[id^="catalog-"]').first().waitFor()
  } finally {
    await browser.close()
  }
}
