import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { loadEmojiCatalog, readRecentReactions, searchEmoji } from '../lib/awardEmoji'
import { EmojiPicker } from './EmojiPicker'

beforeEach(() => globalThis.localStorage.clear())

function renderPicker(mine: string[] = []) {
  const onPick = vi.fn()
  render(<EmojiPicker label="このMR" mine={new Set(mine)} onPick={onPick}><button type="button">絵文字</button></EmojiPicker>)
  fireEvent.click(screen.getByRole('button', { name: '絵文字' }))
  return { onPick, picker: screen.getByRole('dialog', { name: 'このMRに付ける絵文字' }) }
}

it('finds emoji by Japanese words and by GitLab names, and offers only names GitLab knows', async () => {
  const { choices } = await loadEmojiCatalog()
  expect(searchEmoji(choices, 'いいね')[0]?.name).toBe('thumbsup')
  expect(searchEmoji(choices, 'thumbsup')[0]?.name).toBe('thumbsup')
  expect(searchEmoji(choices, 'ロケット').map((choice) => choice.name)).toContain('rocket')
  // Skin-tone variants and flags are left out of the picker.
  expect(choices.some((choice) => /(?:_tone[1-5]|skin_tone)/u.test(choice.name))).toBe(false)
  expect(choices.some((choice) => choice.name.startsWith('flag_'))).toBe(false)
  // GitLab's list gives a few names twice; each is offered once, as the character the name shows as.
  expect(new Set(choices.map((choice) => choice.name)).size).toBe(choices.length)
})

it('starts with the common reactions and picks a search result with Enter', async () => {
  const { onPick, picker } = renderPicker(['thumbsup'])
  const recent = await within(picker).findByRole('grid', { name: 'よく使う' })
  expect(within(recent).getAllByRole('gridcell')).toHaveLength(8)
  expect(within(recent).getByRole('gridcell', { name: /:thumbsup:）、付けています/u })).toHaveAttribute('data-given')

  const search = within(picker).getByRole('combobox', { name: '絵文字を検索' })
  expect(search).toHaveFocus()
  fireEvent.change(search, { target: { value: 'ロケット' } })
  expect(within(picker).getByRole('grid', { name: '検索結果' })).toBeInTheDocument()
  fireEvent.keyDown(search, { isComposing: true, key: 'ArrowDown' })
  fireEvent.keyDown(search, { isComposing: true, key: 'Escape' })
  expect(search).toBeInTheDocument()
  fireEvent.keyDown(search, { isComposing: true, key: 'Enter' })
  expect(onPick).not.toHaveBeenCalled()
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(onPick).toHaveBeenLastCalledWith('rocket')
  expect(readRecentReactions()[0]).toBe('rocket')
})

it('says when nothing matches', async () => {
  const { picker } = renderPicker()
  await within(picker).findByRole('grid', { name: 'よく使う' })
  fireEvent.change(within(picker).getByRole('combobox', { name: '絵文字を検索' }), { target: { value: 'zzzz' } })
  expect(within(picker).getByText('「zzzz」に一致する絵文字はありません')).toBeInTheDocument()
})

it('shows a category and moves a highlight through the grid with the arrow keys, the focus staying in the search box', async () => {
  const { onPick, picker } = renderPicker()
  await within(picker).findByRole('grid', { name: 'よく使う' })
  fireEvent.click(within(picker).getByRole('tab', { name: '食べ物' }))
  // The grid follows once the tab indicator has moved.
  const food = await within(picker).findByRole('grid', { name: '食べ物' })
  expect(within(food).getByRole('gridcell', { name: /:hamburger:/u })).toBeInTheDocument()

  const search = within(picker).getByRole('combobox', { name: '絵文字を検索' })
  search.focus()
  const cells = within(food).getAllByRole('gridcell')
  const highlighted = () => cells.findIndex((cell) => cell.hasAttribute('data-highlighted'))
  const nameOf = (cell: HTMLElement) => cell.getAttribute('aria-label')?.match(/:([\w+-]+):/u)?.[1]
  fireEvent.keyDown(search, { key: 'ArrowDown' })
  expect(highlighted()).toBe(0)
  expect(search).toHaveFocus()
  expect(search).toHaveAttribute('aria-activedescendant', cells[0]!.id)
  fireEvent.keyDown(search, { key: 'ArrowRight' })
  expect(highlighted()).toBe(1)
  fireEvent.keyDown(search, { key: 'ArrowDown' })
  expect(highlighted()).toBe(10)
  fireEvent.keyDown(search, { key: 'ArrowUp' })
  expect(highlighted()).toBe(1)
  // The preview names the highlighted emoji.
  expect(within(picker).getByText(`:${nameOf(cells[1]!)}:`)).toBeInTheDocument()
  // The highlight stops at the top row; typing goes back to the text.
  fireEvent.keyDown(search, { key: 'ArrowUp' })
  expect(highlighted()).toBe(1)
  fireEvent.keyDown(search, { key: 'ArrowLeft' })
  fireEvent.keyDown(search, { key: 'ArrowLeft' })
  expect(highlighted()).toBe(0)
  expect(search).toHaveFocus()

  fireEvent.keyDown(search, { key: 'ArrowRight' })
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(onPick).toHaveBeenCalledOnce()
  expect(onPick).toHaveBeenLastCalledWith(nameOf(cells[1]!))
})

/** A controllable indicator transition. */
function transition() {
  let finish!: () => void
  let cancel!: () => void
  const animation: { playState: string; pending: boolean; finished: Promise<void> } = {
    playState: 'running',
    pending: false,
    finished: new Promise<void>((resolve, reject) => {
      finish = () => { animation.playState = 'finished'; resolve() }
      cancel = () => { animation.playState = 'idle'; reject(new Error('cancelled')) }
    }),
  }
  return { animation: animation as unknown as Animation, finish, cancel }
}

it('shows only the latest tab after its indicator finishes, including after a cancelled transition', async () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getAnimations')
  let animations: Animation[] = []
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value(this: HTMLElement) { return this.getAttribute('role') === 'presentation' ? animations : [] },
  })
  try {
    const { picker } = renderPicker()
    await within(picker).findByRole('grid', { name: 'よく使う' })
    const first = transition()
    animations = [first.animation]
    fireEvent.click(within(picker).getByRole('tab', { name: '食べ物' }))
    expect(within(picker).getByRole('grid', { name: 'よく使う' })).toBeInTheDocument()

    const second = transition()
    animations = [second.animation]
    fireEvent.click(within(picker).getByRole('tab', { name: '動物と自然' }))
    await act(async () => { first.cancel() })
    expect(within(picker).getByRole('grid', { name: 'よく使う' })).toBeInTheDocument()
    const replacement = transition()
    animations = [replacement.animation]
    await act(async () => { second.cancel() })
    expect(within(picker).getByRole('grid', { name: 'よく使う' })).toBeInTheDocument()
    await act(async () => { replacement.finish() })
    expect(within(picker).getByRole('grid', { name: '動物と自然' })).toBeInTheDocument()
    expect(within(picker).queryByRole('grid', { name: '食べ物' })).not.toBeInTheDocument()
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, 'getAnimations', original)
    else Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  }
})

it('keeps search results when a pending tab transition finishes', async () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getAnimations')
  const moving = transition()
  let animations: Animation[] = []
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value(this: HTMLElement) { return this.getAttribute('role') === 'presentation' ? animations : [] },
  })
  try {
    const { picker } = renderPicker()
    await within(picker).findByRole('grid', { name: 'よく使う' })
    animations = [moving.animation]
    fireEvent.click(within(picker).getByRole('tab', { name: '食べ物' }))
    const search = within(picker).getByRole('combobox', { name: '絵文字を検索' })
    fireEvent.change(search, { target: { value: 'ロケット' } })
    await act(async () => { moving.finish() })
    expect(within(picker).getByRole('grid', { name: '検索結果' })).toBeInTheDocument()
    animations = []
    fireEvent.change(search, { target: { value: '' } })
    expect(within(picker).getByRole('grid', { name: '食べ物' })).toBeInTheDocument()
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, 'getAnimations', original)
    else Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  }
})

it('picks an emoji with a click', async () => {
  const { onPick, picker } = renderPicker()
  const recent = await within(picker).findByRole('grid', { name: 'よく使う' })
  fireEvent.click(within(recent).getByRole('gridcell', { name: /:thumbsup:/u }))
  expect(onPick).toHaveBeenLastCalledWith('thumbsup')
})

it('forgets the highlight when the search changes, leaves ← and → to the text, and closes with Escape', async () => {
  const { picker } = renderPicker()
  await within(picker).findByRole('grid', { name: 'よく使う' })
  const search = within(picker).getByRole('combobox', { name: '絵文字を検索' })
  fireEvent.keyDown(search, { key: 'ArrowDown' })
  fireEvent.change(search, { target: { value: 'ロケット' } })
  const results = within(picker).getByRole('grid', { name: '検索結果' })
  const anyHighlighted = () => within(results).getAllByRole('gridcell').some((cell) => cell.hasAttribute('data-highlighted'))
  expect(anyHighlighted()).toBe(false)
  // Until a cell is highlighted, ← and → stay with the text.
  fireEvent.keyDown(search, { key: 'ArrowRight' })
  fireEvent.keyDown(search, { key: 'ArrowLeft' })
  expect(anyHighlighted()).toBe(false)
  fireEvent.keyDown(search, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'このMRに付ける絵文字' })).not.toBeInTheDocument())
})
