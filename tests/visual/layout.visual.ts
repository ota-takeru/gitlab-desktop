import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark'] as const) {
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test.describe(`layout controls / ${theme} / ${reducedMotion}`, () => {
      test.use({ viewport: { width: 1280, height: 840 }, colorScheme: theme, reducedMotion })

      test('keeps focus in the dialog and resizes the split by keyboard', async ({ page }) => {
        await page.goto(`/#foundation/catalog?theme=${theme}`)
        const trigger = page.getByRole('button', { name: 'ダイアログを開く', exact: true })
        await expect(trigger).toBeVisible({ timeout: 30_000 })
        await trigger.focus()
        await page.keyboard.press('Enter')
        const dialog = page.getByRole('dialog', { name: 'レビューを破棄しますか？' })
        await expect(dialog).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('button', { name: 'キャンセル' })).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(dialog.getByRole('button', { name: '破棄する' })).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(trigger).toBeFocused()

        const sample = page.locator('#catalog-style-helpers')
        const handle = sample.getByRole('separator', { name: '一覧の幅' })
        await expect(handle).toBeVisible()
        await handle.focus()
        for (const [key, width] of [['ArrowRight', 256], ['Home', 160], ['End', 400]] as const) {
          await page.keyboard.press(key)
          await expect(handle).toHaveAttribute('aria-valuenow', String(width))
          await expect(handle).toBeFocused()
          await expect(sample.getByText(`一覧 (${width}px)`)).toBeVisible()
        }
        await page.setViewportSize({ width: 960, height: 640 })
        await expect(handle).toBeHidden()
        await expect(sample.getByText('詳細', { exact: true })).toBeVisible()
      })
    })
  }
}
