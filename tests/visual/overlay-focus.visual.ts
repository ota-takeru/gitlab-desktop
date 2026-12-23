import { expect, test, type Locator } from '@playwright/test'

// Measure the outline's outer edge, including a negative offset, against its clipping container.
async function expectInsetFocusRing(control: Locator, container: Locator) {
  await expect(control).toBeFocused()
  await expect(control).toHaveCSS('outline-style', 'solid')
  await expect(control).toHaveCSS('outline-width', '2px')
  expect(await control.evaluate(el => el.matches(':focus-visible'))).toBe(true)
  const ring = await control.evaluate(el => {
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    const inset = -(parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth))
    return { left: rect.left + inset, top: rect.top + inset, right: rect.right - inset, bottom: rect.bottom - inset }
  })
  const bounds = await container.boundingBox()
  expect(bounds).not.toBeNull()
  if (!bounds) return
  expect(ring.left).toBeGreaterThanOrEqual(bounds.x)
  expect(ring.top).toBeGreaterThanOrEqual(bounds.y)
  expect(ring.right).toBeLessThanOrEqual(bounds.x + bounds.width)
  expect(ring.bottom).toBeLessThanOrEqual(bounds.y + bounds.height)
}

for (const theme of ['light', 'dark'] as const) {
  test(`keyboard focus replaces the job log and card frames (${theme})`, async ({ page }) => {
    await page.goto(`/#foundation/catalog?theme=${theme}`)
    const log = page.getByLabel('ジョブログ（サンプル）')
    const card = page.getByRole('button', { name: 'MR 一覧を開く', exact: true })
    for (const control of [log, card]) {
      await expect(control).toHaveCSS('outline-width', '1px', { timeout: 30_000 })
      await control.focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expectInsetFocusRing(control, control)
      await page.keyboard.press('Tab')
      await expect(control).toHaveCSS('outline-width', '1px')
    }
  })

  test(`search submit and tabs keep their keyboard focus rings inside (${theme})`, async ({ page }) => {
    await page.goto(`/#foundation/catalog?theme=${theme}`)
    const search = page.locator('#catalog-search-field')
    const input = search.getByRole('combobox', { name: '検索' })
    const submit = search.getByRole('button', { name: '検索する' })
    await input.focus({ timeout: 30_000 })
    await page.keyboard.press('Tab')
    await expectInsetFocusRing(submit, search.locator('[data-field]').filter({ has: page.getByRole('combobox', { name: '検索' }) }))

    const tabs = page.getByRole('tablist', { name: '並列の一覧（サンプル）' })
    const first = tabs.getByRole('tab', { name: '一覧A' })
    await first.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expectInsetFocusRing(first, tabs)
    await page.keyboard.press('ArrowRight')
    await expectInsetFocusRing(tabs.getByRole('tab', { name: '一覧B' }), tabs)
  })
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`emoji categories follow the indicator (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await page.goto('/#foundation/catalog?theme=light')
    await page.getByRole('button', { name: 'サンプルのコメントにリアクションを追加' }).click({ timeout: 30_000 })
    const picker = page.getByRole('dialog', { name: 'サンプルのコメントに付ける絵文字' })
    const recent = picker.getByRole('grid', { name: 'よく使う' })
    await expect(recent).toBeVisible()
    const categories = picker.getByRole('tablist', { name: '絵文字の分類' })
    if (reducedMotion === 'no-preference') {
      // Hold the movement past the old fixed delay, then complete it without waiting for a wall clock.
      await categories.evaluate(el => el.style.setProperty('--motion-base', '10s'))
    }
    await categories.getByRole('tab', { name: '食べ物' }).click()
    if (reducedMotion === 'no-preference') {
      const moving = await categories.evaluate(el => {
        const animations = el.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition && a.transitionProperty === 'translate')
        for (const animation of animations) {
          animation.pause()
          animation.currentTime = 500
        }
        return animations.length
      })
      expect(moving).toBe(1)
      await expect(recent).toBeVisible()
      await categories.evaluate(el => el.getAnimations({ subtree: true }).forEach(a => a.finish()))
    }
    await expect(picker.getByRole('grid', { name: '食べ物' })).toBeVisible()
    await categories.getByRole('tab', { name: '動物と自然' }).click()
    await categories.getByRole('tab', { name: 'よく使う' }).click()
    await categories.evaluate(el => el.getAnimations({ subtree: true }).forEach(a => a.finish()))
    await expect(recent).toBeVisible()
  })

  test(`menu hands focus to the editor and recovers it on Escape (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await page.goto('/#foundation/catalog?theme=light')
    const trigger = page.locator('#catalog-overlays').getByRole('button', { name: 'その他の操作' })
    await trigger.focus({ timeout: 30000 })
    await page.keyboard.press('ArrowDown')
    const edit = page.getByRole('menuitem', { name: 'タイトルを編集' })
    await expect(edit).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.type('abc')
    const dialog = page.getByRole('dialog', { name: 'タイトルを編集' })
    const input = dialog.getByRole('textbox')
    await expect(input).toHaveValue('abc')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(input).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
}

test('Escape clears a closed combobox and choosing a reviewer keeps the list open', async ({ page }) => {
  await page.goto('/#foundation/catalog?theme=light')
  const fields = page.locator('#catalog-selects')
  const single = fields.getByRole('combobox', { name: '担当者', exact: true })
  await expect(single).toHaveValue(/@sample/, { timeout: 30000 })
  await single.focus()
  await single.press('Escape')
  await expect(single).toHaveValue('')
  await single.pressSequentially('sample')
  await expect(single).toHaveAttribute('aria-expanded', 'true')
  await single.press('ArrowDown')
  await single.press('Enter')
  await expect(single).toHaveValue(/@sample/)
  await single.press('Control+a')
  await single.press('Backspace')
  await expect(single).toHaveValue('')
  await single.press('Tab')
  await expect(single).toHaveValue('')

  const multi = fields.getByRole('combobox', { name: 'レビュアー', exact: true })
  await multi.focus()
  await multi.press('Escape')
  await multi.press('ArrowDown')
  await expect(page.getByRole('option').first()).toBeVisible()
  await multi.press('Enter')
  await expect(multi).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('option', { selected: true })).toHaveCount(1)
  await multi.press('Escape')
  await expect(multi).toHaveAttribute('aria-expanded', 'false')
})

test('an optional toggle can be cleared and its focus ring survives forced colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('/#foundation/catalog?theme=dark')
  const toggle = page.locator('#catalog-toggles').getByRole('button', { name: 'ライト', exact: true })
  await toggle.focus({ timeout: 30000 })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.press('Space')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveCSS('outline-style', 'solid')
  await expect(toggle).toHaveCSS('outline-width', '2px')
})

test('moves one file tooltip between rows during scrolling and keyboard focus', async ({ page }) => {
  await page.goto('/#foundation/catalog?theme=light')
  const list = page.getByLabel('ファイル一覧のサンプル')
  const input = list.getByRole('button', { name: 'Input.tsx' })
  const next = list.getByRole('button', { name: 'Select.tsx' })
  await input.hover({ timeout: 30_000 })
  const popup = page.getByRole('tooltip')
  await expect(popup).toHaveText('src/ui/Input.tsx')
  await expect(input).toHaveAccessibleDescription('src/ui/ Input.tsx')
  await list.evaluate(el => { el.scrollTop = 32 })
  await expect(popup).toHaveText('src/ui/Select.tsx')
  await expect(input).not.toHaveAttribute('aria-describedby')
  await page.mouse.move(0, 0)
  await expect(popup).toBeHidden()
  await next.focus()
  await page.keyboard.press('Tab')
  await expect(popup).toHaveText('src/ui/TextArea.tsx')
  await page.keyboard.press('Escape')
  await expect(popup).toBeHidden()
})

test('IME conversion leaves the MR title dialog open until the next Escape', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened&mr=101-42&tab=discussion')
  await page.getByRole('button', { name: 'その他の操作', exact: true }).click({ timeout: 30_000 })
  await page.getByRole('menuitem', { name: /タイトルを編集/ }).click()
  const dialog = page.getByRole('dialog', { name: 'タイトルを編集' })
  const input = dialog.getByRole('textbox')
  await input.fill('')
  await convertText(input, '変換')
  await expect(input).toHaveValue('変換')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('IME conversion does not choose an emoji until the next Enter', async ({ page }) => {
  await page.goto('/#foundation/catalog?theme=light')
  await page.getByRole('button', { name: 'サンプルのコメントにリアクションを追加' }).click({ timeout: 30_000 })
  const input = page.getByRole('combobox', { name: '絵文字を検索' })
  await expect(input).toBeFocused()
  await convertText(input, 'ロケット')
  await expect(input).toHaveValue('ロケット')
  await page.keyboard.press('Enter')
  await expect(input).toBeHidden()
})

test('IME conversion leaves the search pending until the next Enter', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened')
  const row = page.locator('[data-state="active"] [data-mr-id="101-42"]').first()
  await expect(row).toBeVisible({ timeout: 30_000 })
  await page.keyboard.press('Control+k')
  const search = page.locator('[data-search-target]:focus')
  await expect(search).toBeFocused()
  const before = page.url()
  await convertText(search, '検索')
  await expect(search).toHaveValue('検索')
  await expect(page).toHaveURL(before)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/search=%E6%A4%9C%E7%B4%A2/)
})

test('IME conversion keeps the reply editor open', async ({ page }) => {
  await page.goto('/?fixture=ready&theme=light#client/mrs?reviewer=self&state=opened&mr=101-42&tab=discussion')
  await page.getByRole('button', { name: '返信', exact: true }).first().click()
  const editor = page.locator('.ProseMirror').first()
  await editor.click()
  await convertText(editor, '返信')
  await expect(editor).toHaveText('返信')
})

// Exercise Chromium's composition state. The Windows candidate window still needs a native check.
async function convertText(input: Locator, text: string) {
  const page = input.page()
  const session = await page.context().newCDPSession(page)
  const keys = await input.evaluateHandle(el => {
    const observed: string[] = []
    const controller = new AbortController()
    el.addEventListener('compositionend', () => controller.abort(), { once: true })
    el.addEventListener('keydown', event => {
      if (event instanceof KeyboardEvent && event.isComposing) observed.push(event.code)
    }, { signal: controller.signal })
    return observed
  })
  await session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
  const sequence = ['ArrowDown', 'Escape', 'Enter']
  for (const key of sequence) {
    await page.keyboard.press(key)
    await expect(input).toBeFocused()
  }
  expect(await keys.jsonValue()).toEqual(sequence)
  await session.send('Input.insertText', { text })
  await session.detach()
}
