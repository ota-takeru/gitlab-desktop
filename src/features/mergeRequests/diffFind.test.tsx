import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MaximizeProvider } from '../../app/shell/AppFrame'
import { renderWithQueries as render } from '../../test/renderWithQueries'
import { keyMapWrapper } from '../../test/WithKeyMap'
import type { Diff } from '../../types/gitlab'
import { fileMatches, nextMatch, type FindMatch } from './diffFind'
import { parseDiff } from './diffParser'
import { DiffViewer } from './DiffViewer'

function makeDiff(diff: string, path: string): Diff {
  return { oldPath: path, newPath: path, diff, newFile: false, deletedFile: false, renamedFile: false, tooLarge: false, collapsed: false }
}

const FILES = [
  makeDiff('@@ -1,2 +1,3 @@\n first needle\n-old needle\n+new\n+last\n', 'src/a.ts'),
  makeDiff('@@ -1,2 +1,3 @@\n plain\n+added needle\n tail\n', 'src/b.ts'),
  makeDiff('@@ -1 +1 @@\n-gone\n+needle here\n', 'src/c.ts'),
]

function Harness({ content, loading = false, diffs = FILES, first, view: firstView = 'diff' }: { content?: string; loading?: boolean; diffs?: Diff[]; first?: string; view?: 'diff' | 'file' }) {
  const [selected, setSelected] = useState<string | null>(first ?? diffs[0].newPath)
  const [view, setView] = useState<'diff' | 'file'>(firstView)
  return <MaximizeProvider><DiffViewer diffs={diffs} fileContent={content} fileLoading={loading} onComment={vi.fn()} onSelectFile={setSelected} onViewChange={setView} selectedFile={selected} selectedPosition={undefined} view={view} /><textarea aria-label="コメント" /></MaximizeProvider>
}

const shownPath = () => document.querySelector('bdi')?.textContent
const field = () => within(screen.getByRole('search')).getByRole('textbox')
const press = (key: string, more: object = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more })
const open = () => press('f', { ctrlKey: true })
const type = (value: string) => fireEvent.change(field(), { target: { value } })
const active = () => document.querySelector('[data-search-active="true"]')?.textContent ?? null

describe('the search of the code', () => {
  const appKeys = vi.fn(() => true)
  const show = (props: Parameters<typeof Harness>[0] = {}) => render(<Harness {...props} />, { wrapper: keyMapWrapper(appKeys) })
  beforeEach(() => { localStorage.clear(); appKeys.mockClear() })
  afterEach(() => window.getSelection()?.removeAllRanges())

  it('opens from the key and from the button of the file heading, and is not there before', () => {
    show()
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
    // The webview's own search never opens with it.
    expect(open()).toBe(false)
    expect(field()).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '検索を閉じる' }))
    expect(screen.queryByRole('search')).not.toBeInTheDocument()

    const button = screen.getByRole('button', { name: 'コードを検索' })
    fireEvent.click(button)
    expect(field()).toHaveFocus()
    expect(button).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button)
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
  })

  it('goes through the files in the order the tree shows them', () => {
    // GitLab sorts by path; the tree lists folders first.
    show({ diffs: [makeDiff('@@ -1 +1 @@\n-old\n+needle one\n', 'README.md'), ...FILES.slice(1)], first: 'src/b.ts' })
    open()
    type('needle')
    press('Enter')
    expect(shownPath()).toBe('src/b.ts')
    press('Enter')
    expect(shownPath()).toBe('src/c.ts')
    press('Enter')
    expect(shownPath()).toBe('README.md')
  })

  it('steps with Enter and Shift+Enter, and with F3 and Ctrl+G from anywhere', () => {
    show()
    open()
    type('needle')
    expect(screen.getByText('0/4')).toBeInTheDocument()
    press('Enter', { isComposing: true })
    expect(screen.getByText('0/4')).toBeInTheDocument()
    press('Enter')
    expect(active()).toContain('first needle')
    press('Enter')
    expect(active()).toContain('old needle')
    press('Enter', { shiftKey: true })
    expect(active()).toContain('first needle')

    act(() => screen.getByRole('textbox', { name: 'コメント' }).focus())
    press('F3')
    expect(active()).toContain('old needle')
    press('g', { ctrlKey: true })
    expect(shownPath()).toBe('src/b.ts')
    expect(active()).toContain('added needle')
    press('F3', { shiftKey: true })
    expect(shownPath()).toBe('src/a.ts')
    // The keyboard stays where the reader was writing.
    expect(screen.getByRole('textbox', { name: 'コメント' })).toHaveFocus()
  })

  it('starts from the file on screen, also after the reader moved to another one', () => {
    show({ first: 'src/b.ts' })
    open()
    type('needle')
    press('Enter')
    expect(shownPath()).toBe('src/b.ts')
    expect(screen.getByText('3/4')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '前のファイル' }))
    expect(shownPath()).toBe('src/a.ts')
    press('F3')
    expect(shownPath()).toBe('src/a.ts')
    expect(screen.getByText('1/4')).toBeInTheDocument()
  })

  it('closes with Esc before anything else takes the key, and keeps the text for the next time', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: '差分を最大表示' }))
    open()
    type('needle')
    press('Enter')
    press('Escape')
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
    expect(appKeys).not.toHaveBeenCalled()
    expect(document.querySelector('mark')).toBeNull()
    // The reader goes on from the line found.
    expect(document.activeElement).toHaveTextContent('first needle')
    expect(screen.getByRole('button', { name: '最大表示を解除 (Esc)' })).toBeInTheDocument()

    open()
    expect(field()).toHaveValue('needle')
    expect((field() as HTMLInputElement).selectionEnd).toBe('needle'.length)
    press('Escape')
    press('Escape')
    expect(screen.getByRole('button', { name: '差分を最大表示' })).toBeInTheDocument()
    expect(appKeys).not.toHaveBeenCalled()
  })

  it('opens from a comment being written and gives the keyboard back to it', () => {
    show()
    const comment = screen.getByRole('textbox', { name: 'コメント' })
    act(() => comment.focus())
    expect(open()).toBe(false)
    expect(field()).toHaveFocus()
    type('needle')
    press('Enter')
    press('Escape')
    expect(comment).toHaveFocus()
  })

  it('opens with F3 and goes to the first hit of the last text', async () => {
    show()
    open()
    type('here')
    press('Escape')
    press('F3')
    await waitFor(() => expect(active()).toContain('needle here'))
    expect(shownPath()).toBe('src/c.ts')
  })

  it('searches for the code that is chosen', () => {
    show()
    const code = screen.getByText('new')
    window.getSelection()!.selectAllChildren(code)
    open()
    expect(field()).toHaveValue('new')
  })

  it('takes the keys over a dialog without opening under it', () => {
    show()
    const dialog = document.body.appendChild(document.createElement('div'))
    dialog.setAttribute('role', 'dialog')
    const inside = dialog.appendChild(document.createElement('button'))
    act(() => inside.focus())
    expect(open()).toBe(false)
    expect(press('F3')).toBe(false)
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
    dialog.remove()
  })

  it('searches the whole file in place, with the lines removed from it', () => {
    show({ content: 'first needle\nnew\nlast\nfar needle\n', view: 'file' })
    open()
    expect(screen.getByRole('textbox', { name: 'このファイル内を検索' })).toHaveFocus()
    type('needle')
    expect(Array.from(document.querySelectorAll('mark'), (mark) => mark.textContent)).toEqual(['needle', 'needle', 'needle'])
    press('Enter')
    expect(active()).toBe('1first needle')
    press('Enter')
    expect(active()).toBe('old needle')
    press('Enter')
    expect(active()).toBe('4far needle')
    press('Enter')
    expect(active()).toBe('1first needle')
    expect(shownPath()).toBe('src/a.ts')
    expect(screen.getAllByTestId('file-line')).toHaveLength(4)

    type('nowhere')
    expect(screen.getByText('このファイルに一致する行はありません。')).toBeInTheDocument()
  })

  it('takes a step asked for while the whole file is still read once it is there', () => {
    const view = show({ loading: true, view: 'file' })
    open()
    type('needle')
    press('Enter')
    expect(screen.queryByText('このファイルに一致する行はありません。')).not.toBeInTheDocument()
    view.rerender(<Harness content={'first needle\nnew\nlast\n'} view="file" />)
    expect(active()).toBe('1first needle')
  })

  it('opens a fold of the whole file around the line found', () => {
    show({ content: 'class A {\n  a() {\n    needle()\n  }\n}\n', diffs: [makeDiff('@@ -9 +9 @@\n-a\n+b\n', 'src/a.ts')], view: 'file' })
    fireEvent.click(screen.getByRole('button', { name: '3行を折りたたむ' }))
    expect(screen.getAllByTestId('file-line')).toHaveLength(2)
    open()
    type('needle')
    press('Enter')
    expect(active()).toContain('needle()')
  })

  it('shows the source of a rendered file only while searching it', () => {
    const readme = [makeDiff('@@ -1,2 +1,3 @@\n # Title\n+needle text\n end\n', 'README.md')]
    show({ content: '# Title\nneedle text\nend\n', diffs: readme, view: 'file' })
    expect(screen.queryAllByTestId('file-line')).toHaveLength(0)
    open()
    expect(screen.queryAllByTestId('file-line')).toHaveLength(0)
    type('needle')
    expect(screen.getAllByTestId('file-line')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: /Markdown/u })).not.toBeInTheDocument()
    press('Escape')
    expect(screen.queryAllByTestId('file-line')).toHaveLength(0)
    expect(screen.getByRole('heading', { name: 'Title' })).toBeInTheDocument()
  })

  it('keeps the filter of the file list to the list, where Esc clears it first', () => {
    show()
    const list = screen.getByRole('navigation', { hidden: true, name: '変更ファイル' })
    expect(screen.getAllByRole('textbox', { hidden: true, name: 'ファイル名を検索' })).toHaveLength(1)
    const filter = within(list).getByRole('textbox', { hidden: true, name: 'ファイル名を検索' })
    fireEvent.change(filter, { target: { value: 'b.ts' } })
    fireEvent.keyDown(filter, { key: 'Escape' })
    expect(filter).toHaveValue('')
    expect(appKeys).not.toHaveBeenCalled()
    fireEvent.keyDown(filter, { key: 'Escape' })
    expect(appKeys).toHaveBeenCalledTimes(1)
  })
})

describe('nextMatch', () => {
  const at = (path: string, line: number): FindMatch => ({ path, side: 'diff', line, at: line })
  const paths = ['a', 'b', 'c']
  const matches = [at('a', 1), at('a', 8), at('c', 2)]

  it('goes on from the place on screen, and round at the ends', () => {
    expect(nextMatch(matches, 1, null, { path: 'a', at: 5 }, paths)).toEqual(at('a', 8))
    expect(nextMatch(matches, -1, null, { path: 'a', at: 5 }, paths)).toEqual(at('a', 1))
    expect(nextMatch(matches, 1, null, { path: 'b', at: 0 }, paths)).toEqual(at('c', 2))
    expect(nextMatch(matches, -1, null, { path: 'b', at: 0 }, paths)).toEqual(at('a', 8))
    expect(nextMatch(matches, 1, null, { path: 'c', at: 3 }, paths)).toEqual(at('a', 1))
    expect(nextMatch(matches, -1, null, { path: 'a', at: 0 }, paths)).toEqual(at('c', 2))
  })

  it('goes on from the last match while it is still one', () => {
    expect(nextMatch(matches, 1, at('a', 1), { path: 'a', at: 0 }, paths)).toEqual(at('a', 8))
    expect(nextMatch(matches, 1, at('c', 2), { path: 'c', at: 0 }, paths)).toEqual(at('a', 1))
    expect(nextMatch(matches, 1, at('a', 5), { path: 'a', at: 5 }, paths)).toEqual(at('a', 8))
    expect(nextMatch([], 1, null, { path: 'a', at: 0 }, paths)).toBeNull()
  })
})

it('finds the removed lines of a whole file above the line they came before', () => {
  const { lines } = parseDiff('@@ -1,3 +1,2 @@\n one x\n-two x\n+2 x\n-three x\n', 'a', 'a')
  expect(fileMatches('a', 'one x\n2 x\n', lines, 'x').map(({ side, line }) => [side, line])).toEqual([['new', 1], ['old', 2], ['old', 3], ['new', 2]])
  // Not shown when the file is not the one the diff was made from, so not found either.
  expect(fileMatches('a', 'one x\nother x\n', lines, 'x').map(({ side }) => side)).toEqual(['new', 'new'])
})
