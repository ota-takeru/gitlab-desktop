import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState, useSyncExternalStore } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Diff, Discussion, Position } from '../../types/gitlab'
import { MaximizeProvider } from '../../app/shell/AppFrame'
import { DiffViewer } from './DiffViewer'
import { setFilesReviewed, type ReviewedFileContext } from './useReviewedFiles'
import { keyMapWrapper } from '../../test/WithKeyMap'

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }))
vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: queryMock }))

function makeDiff(diff: string, path = 'src/example.ts'): Diff {
  return { oldPath: path, newPath: path, diff, newFile: false, deletedFile: false, renamedFile: false, tooLarge: false, collapsed: false }
}

const change = '@@ -1 +1 @@\n-old\n+new\n'

function Harness({ context, diffs, discussions, fileContent, fileSource }: { context?: ReviewedFileContext; diffs: Diff[]; discussions?: Discussion[]; fileContent?: string; fileSource?: { beforeSha?: string; sessionId: string; projectId: string; sha: string } }) {
  const [selectedFile, setSelectedFile] = useState<string | null>(diffs[0].newPath)
  const [view, setView] = useState<'diff' | 'file'>('diff')
  return <DiffViewer discussionHeadSha="head" discussions={discussions} diffs={diffs} fileContent={fileContent} fileSource={fileSource} onComment={vi.fn()} onSelectFile={setSelectedFile} onViewChange={setView} reviewContext={context} selectedFile={selectedFile} selectedPosition={undefined} view={view} />
}

const shownPath = (container: HTMLElement) => container.querySelector('bdi')?.textContent

describe('DiffViewer review flow', () => {
  beforeEach(() => {
    localStorage.clear()
    queryMock.mockReset()
  })

  it('moves on from the file chosen last while its diff is still rendering', () => {
    const onSelectFile = vi.fn()
    const diffs = [makeDiff(change, 'src/a.ts'), makeDiff(change, 'src/b.ts'), makeDiff(change, 'src/c.ts')]
    // The selection the parent holds stays where it was, as while a transition renders the file chosen.
    render(<DiffViewer diffs={diffs} onComment={vi.fn()} onSelectFile={onSelectFile} onViewChange={vi.fn()} selectedFile="src/a.ts" selectedPosition={undefined} view="diff" />, { wrapper: keyMapWrapper() })

    fireEvent.keyDown(document.body, { key: ']' })
    fireEvent.keyDown(document.body, { key: ']' })
    fireEvent.keyDown(document.body, { key: ']' })
    expect(onSelectFile.mock.calls.map(([path]) => path)).toEqual(['src/b.ts', 'src/c.ts'])
    fireEvent.keyDown(document.body, { key: '[' })
    expect(onSelectFile).toHaveBeenLastCalledWith('src/b.ts')

    // A file chosen in the list counts too, even the one still on screen.
    fireEvent.click(within(screen.getByRole('navigation', { hidden: true, name: '変更ファイル' })).getByRole('button', { hidden: true, name: /^src\/a\.ts/u }))
    fireEvent.keyDown(document.body, { key: ']' })
    expect(onSelectFile).toHaveBeenLastCalledWith('src/b.ts')
  })

  it('marks threads per file, unresolved ones with their own icon and name', () => {
    const author = { id: '9', name: 'Colleague', username: 'colleague' }
    const at = (path: string): Position => ({ baseSha: 'base', headSha: 'head', newLine: 1, newPath: path, oldPath: path, positionType: 'text', startSha: 'start' })
    const thread = (id: string, path: string, resolved: boolean): Discussion => ({ id, individualNote: false, notes: [{ author, body: id, createdAt: '2026-01-01T00:00:00.000Z', id: `${id}-note`, position: at(path), resolvable: true, resolved, system: false }] })
    render(<Harness diffs={[makeDiff(change, 'src/a.ts'), makeDiff(change, 'src/b.ts'), makeDiff(change, 'src/c.ts')]} discussions={[thread('t1', 'src/a.ts', false), thread('t2', 'src/a.ts', true), thread('t3', 'src/b.ts', true)]} />)

    const navigation = screen.getByRole('navigation', { hidden: true, name: '変更ファイル' })
    expect(within(navigation).getByRole('button', { hidden: true, name: 'src/a.ts、追加1行、削除1行、スレッド2件（未解決1件）' })).toBeInTheDocument()
    expect(within(navigation).getByRole('button', { hidden: true, name: 'src/b.ts、追加1行、削除1行、スレッド1件（すべて解決済み）' })).toBeInTheDocument()
    expect(within(navigation).getByRole('button', { hidden: true, name: 'src/c.ts、追加1行、削除1行' })).toBeInTheDocument()
    expect(within(navigation).getByRole('img', { hidden: true, name: 'スレッド2件（未解決1件）' })).toHaveAttribute('data-unresolved', 'true')
    expect(within(navigation).getByRole('img', { hidden: true, name: 'スレッド1件（すべて解決済み）' })).not.toHaveAttribute('data-unresolved')

    fireEvent.click(screen.getByRole('button', { hidden: true, name: '一覧表示' }))
    expect(within(navigation).getByRole('button', { hidden: true, name: 'src/a.ts、追加1行、削除1行、スレッド2件（未解決1件）' })).toBeInTheDocument()
  })

  it('counts reviewed files and opens the next unreviewed file after marking one', () => {
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    const diffs = [makeDiff(change, 'src/a.ts'), makeDiff(change, 'src/b.ts'), makeDiff(change, 'src/c.ts')]
    setFilesReviewed(context, [diffs[1]], true)
    const { container } = render(<Harness context={context} diffs={diffs} />)
    expect(screen.getByText('確認済み 1/3')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '確認済みにする' }))
    // The reviewed b.ts is skipped.
    expect(shownPath(container)).toBe('src/c.ts')
    expect(screen.getByText('確認済み 2/3')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { hidden: true, name: '変更ファイル' })).getByRole('button', { hidden: true, name: 'src/a.ts、追加1行、削除1行、確認済み' })).toBeInTheDocument()

    // With nothing left to review, and when unmarking, the file stays.
    fireEvent.click(screen.getByRole('button', { name: '確認済みにする' }))
    expect(shownPath(container)).toBe('src/c.ts')
    expect(screen.getByText('確認済み 3/3')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '確認済み' }))
    expect(shownPath(container)).toBe('src/c.ts')
    expect(screen.getByText('確認済み 2/3')).toBeInTheDocument()
  })

  it('counts and opens only the files that can be marked', () => {
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    const diffs = [
      makeDiff(change, 'src/a.ts'),
      { ...makeDiff('', 'src/b.ts'), tooLarge: true },
      { ...makeDiff(change, 'src/c.ts'), collapsed: true },
      makeDiff('@@ -1,2 +1,2 @@\n-old\n+new\n', 'src/d.ts'),
      makeDiff('', 'src/e.ts'),
      makeDiff(change, 'src/f.ts'),
    ]
    const { container } = render(<Harness context={context} diffs={diffs} />)
    expect(screen.getByText('確認済み 0/2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '確認済みにする' }))
    expect(shownPath(container)).toBe('src/f.ts')
    fireEvent.click(screen.getByRole('button', { name: '確認済みにする' }))
    expect(shownPath(container)).toBe('src/f.ts')
    expect(screen.getByText('確認済み 2/2')).toBeInTheDocument()
  })

  it('follows the order of the file list on screen, in its count, its keys and after a file is marked', () => {
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    // GitLab sorts by path; the tree lists folders first.
    const diffs = [makeDiff(change, 'README.md'), makeDiff(change, 'lib/z.ts'), makeDiff(change, 'src/a.ts')]
    function Unchosen() {
      const [selectedFile, setSelectedFile] = useState<string | null>(null)
      return <DiffViewer diffs={diffs} onComment={vi.fn()} onSelectFile={setSelectedFile} onViewChange={vi.fn()} reviewContext={context} selectedFile={selectedFile} selectedPosition={undefined} view="diff" />
    }
    const { container } = render(<Unchosen />, { wrapper: keyMapWrapper() })
    // The first file of the list is the one it opens on.
    expect(shownPath(container)).toBe('lib/z.ts')
    expect(screen.getByText('1/3')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: ']' })
    expect(shownPath(container)).toBe('src/a.ts')
    fireEvent.keyDown(document.body, { key: ']' })
    expect(shownPath(container)).toBe('README.md')
    expect(screen.getByText('3/3')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '確認済みにする' }))
    expect(shownPath(container)).toBe('lib/z.ts')

    fireEvent.click(screen.getByRole('button', { hidden: true, name: '一覧表示' }))
    expect(shownPath(container)).toBe('lib/z.ts')
    expect(screen.getByText('2/3')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: '[' })
    expect(shownPath(container)).toBe('README.md')
  })

  it('keeps the file it opened on while later pages of the diff add files before it', () => {
    const view = (diffs: Diff[], revision = 'mr') => <DiffViewer diffs={diffs} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} revision={revision} selectedFile={null} selectedPosition={undefined} view="diff" />
    const first = [makeDiff(change, 'README.md'), makeDiff(change, 'src/a.ts')]
    const later = [...first, makeDiff(change, 'lib/z.ts')]
    const { container, rerender } = render(view(first))
    expect(shownPath(container)).toBe('src/a.ts')
    rerender(view(later))
    expect(shownPath(container)).toBe('src/a.ts')
    expect(screen.getByText('2/3')).toBeInTheDocument()
    rerender(view(later, 'commit'))
    expect(shownPath(container)).toBe('lib/z.ts')
  })

  it('chooses the file whose whole content is opened, so that the content is read for it', () => {
    const onSelectFile = vi.fn()
    render(<DiffViewer diffs={[makeDiff(change, 'README.md'), makeDiff(change, 'src/a.ts')]} onComment={vi.fn()} onSelectFile={onSelectFile} onViewChange={vi.fn()} selectedFile={null} selectedPosition={undefined} view="diff" />)
    fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
    expect(onSelectFile).toHaveBeenCalledExactlyOnceWith('src/a.ts', true)
  })

  it('marks a line whose ending is all that changed, in both layouts', () => {
    render(<Harness diffs={[makeDiff('@@ -1,2 +1,2 @@\n-same\r\n-end\n+same\n+end\n\\ No newline at end of file\n')]} />)
    const marks = () => screen.getAllByRole('img', { name: /改行|CRLF/u }).map((mark) => [mark.closest('[data-kind]')?.getAttribute('data-kind'), mark.getAttribute('aria-label')])
    expect(marks()).toEqual([['remove', '行末がCRLF'], ['add', '末尾に改行なし']])
    fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))
    expect(marks()).toEqual([['remove', '行末がCRLF'], ['add', '末尾に改行なし']])
  })

  it('shows the diff of a deleted file, which has all of it, among whole files', () => {
    const deleted = { ...makeDiff('@@ -1,2 +0,0 @@\n-one\n-two\n', 'src/b.ts'), deletedFile: true }
    const { container } = render(<Harness diffs={[makeDiff(change, 'src/a.ts'), deleted]} fileContent={'new\n'} />, { wrapper: keyMapWrapper() })
    const viewSwitch = () => screen.queryByRole('group', { name: '差分とファイル全体の切り替え' })
    fireEvent.click(within(viewSwitch()!).getByRole('button', { name: 'ファイル全体' }))
    expect(container.querySelector('[data-diff-rows]')).toBeNull()
    fireEvent.keyDown(document.body, { key: ']' })
    expect(shownPath(container)).toBe('src/b.ts')
    expect(screen.getAllByTestId('diff-line').map((row) => row.getAttribute('data-kind'))).toEqual(['remove', 'remove'])
    expect(viewSwitch()).toBeNull()
    // The choice stays for the files that have a whole form.
    fireEvent.keyDown(document.body, { key: '[' })
    expect(within(viewSwitch()!).getByRole('button', { name: 'ファイル全体' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('leaves the count out when no file can be marked', () => {
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    render(<Harness context={context} diffs={[{ ...makeDiff('', 'src/a.ts'), tooLarge: true }]} />)
    expect(screen.queryByText(/^確認済み/u)).not.toBeInTheDocument()
  })

  it('steps through files with ] and [ except while typing or in a dialog', () => {
    const { container } = render(<Harness diffs={[makeDiff(change, 'src/a.ts'), makeDiff(change, 'src/b.ts')]} />, { wrapper: keyMapWrapper() })
    expect(screen.getByRole('button', { name: '次のファイル' })).toHaveAttribute('aria-keyshortcuts', ']')

    fireEvent.keyDown(document.body, { key: ']' })
    expect(shownPath(container)).toBe('src/b.ts')
    fireEvent.keyDown(document.body, { key: ']' })
    expect(shownPath(container)).toBe('src/b.ts')

    fireEvent.keyDown(document.body, { ctrlKey: true, key: 'f' })
    fireEvent.keyDown(screen.getByRole('textbox', { name: '全ファイルの差分を検索' }), { key: '[' })
    expect(shownPath(container)).toBe('src/b.ts')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    fireEvent.keyDown(document.body, { ctrlKey: true, key: '[' })
    expect(shownPath(container)).toBe('src/b.ts')

    // A dialog is drawn outside the screen and keeps the keys typed in it.
    const dialog = document.body.appendChild(document.createElement('div'))
    dialog.setAttribute('role', 'dialog')
    const inside = dialog.appendChild(document.createElement('button'))
    fireEvent.keyDown(inside, { key: '[' })
    expect(shownPath(container)).toBe('src/b.ts')
    dialog.remove()

    fireEvent.keyDown(document.body, { key: '[' })
    expect(shownPath(container)).toBe('src/a.ts')
  })

  it('does not step through files while an open menu or list has the keyboard', () => {
    const { container } = render(<Harness diffs={[makeDiff(change, 'src/a.ts'), makeDiff(change, 'src/b.ts')]} />, { wrapper: keyMapWrapper() })
    for (const role of ['menu', 'menubar', 'listbox']) {
      const menu = document.body.appendChild(document.createElement('div'))
      menu.setAttribute('role', role)
      const item = menu.appendChild(document.createElement('div'))
      item.tabIndex = -1
      fireEvent.keyDown(item, { key: ']' })
      expect(shownPath(container)).toBe('src/a.ts')
      menu.remove()
    }
    fireEvent.keyDown(document.body, { key: ']' })
    expect(shownPath(container)).toBe('src/b.ts')
  })

  it('keeps the diff and an open line comment editor mounted when Blame is toggled', () => {
    queryMock.mockReturnValue({ data: undefined, error: null, loading: false, refreshing: false, refresh: vi.fn(), snapshot: null, stale: false })
    const diff = makeDiff(change)
    const position: Position = { baseSha: 'base', headSha: 'head', newLine: 1, newPath: diff.newPath, oldPath: diff.oldPath, positionType: 'text', startSha: 'base' }
    render(<DiffViewer diffs={[diff]} fileSource={{ projectId: '15', sessionId: 's1', sha: 'head-sha' }} lineComposer={{ node: <textarea aria-label="composer" />, position }} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile={diff.newPath} selectedPosition={undefined} view="diff" />)
    const editor = screen.getByRole('textbox', { name: 'composer' }) as HTMLTextAreaElement
    fireEvent.change(editor, { target: { value: 'half-written' } })

    fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
    expect(screen.getByRole('button', { name: 'Blame' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('textbox', { name: 'composer' })).toBe(editor)
    fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
    expect(screen.getByRole('textbox', { name: 'composer' })).toBe(editor)
    expect(editor.value).toBe('half-written')
  })

  describe('origin of lines', () => {
    const panel = () => screen.queryByRole('region', { name: /行目の経緯$/u })
    const line = () => screen.getByRole('button', { name: /1行目のBlame: cccccccc/u })
    const openOrigin = (onEscape = vi.fn(() => true)) => {
      const none = { data: null, error: null, loading: false, refresh: vi.fn() }
      const blame = { ...none, data: [{ authorName: 'Alice', commitId: 'c'.repeat(40), committedAt: '2026-09-01T10:00:00Z', lines: ['new'], title: 'Change a' }] }
      queryMock.mockImplementation((_session: string, query: { kind: string } | null) => query?.kind === 'blame' ? blame : none)
      const { container } = render(<MaximizeProvider><Harness diffs={[makeDiff(change), makeDiff(change, 'src/other.ts')]} fileSource={{ projectId: '15', sessionId: 's1', sha: 'head-sha' }} /></MaximizeProvider>, { wrapper: keyMapWrapper((event) => event.key === 'Escape' && onEscape()) })
      if (screen.getByRole('button', { name: 'Blame' }).getAttribute('aria-pressed') !== 'true') fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
      fireEvent.click(line())
      expect(panel()).toBeInTheDocument()
      return { container, onEscape }
    }

    it('opens beside the diff and closes with Esc, before Esc leaves the screen', () => {
      const { container, onEscape } = openOrigin()
      expect(container.querySelector('[data-diff-row]')).toBeVisible()
      expect(line()).toHaveAttribute('aria-current', 'true')
      // Opened with the keyboard, it has the keyboard, which goes back to the line.
      expect(panel()).toHaveFocus()
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(panel()).not.toBeInTheDocument()
      expect(line()).toHaveFocus()
      expect(onEscape).not.toHaveBeenCalled()
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(onEscape).toHaveBeenCalledOnce()
    })

    it('closes before Esc restores a maximized diff, and leaves the app history alone', () => {
      const entries = window.history.length
      openOrigin()
      fireEvent.click(screen.getByRole('button', { name: '差分を最大表示' }))
      expect(panel()).toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(panel()).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '差分を最大表示' })).not.toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(screen.getByRole('button', { name: '差分を最大表示' })).toBeInTheDocument()
      expect(window.history.length).toBe(entries)
    })

    it('closes when another file is chosen, and stays when Blame is turned off', () => {
      const { container } = openOrigin()
      fireEvent.keyDown(document.body, { key: ']' })
      expect(shownPath(container)).toBe('src/other.ts')
      expect(panel()).not.toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: '[' })
      expect(panel()).not.toBeInTheDocument()

      fireEvent.click(line())
      fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
      expect(screen.queryByRole('button', { name: /のBlame:/u })).not.toBeInTheDocument()
      expect(panel()).toBeInTheDocument()
      // The commit it was opened from is gone, so its line gets the keyboard.
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(panel()).not.toBeInTheDocument()
      expect(document.activeElement).toHaveAttribute('data-file-anchor', '1')
    })

    it('names the author again in the Blame column where a hunk starts and below comments', () => {
      const refresh = vi.fn()
      const none = { data: null, error: null, loading: false, refresh }
      const blame = { data: [{ authorName: 'Alice', commitId: 'e'.repeat(40), committedAt: '2026-09-01T10:00:00Z', lines: Array.from({ length: 80 }, () => 'x'), title: 'Add' }], error: null, loading: false, refresh }
      queryMock.mockImplementation((_session: string, query: { kind: string } | null) => query?.kind === 'blame' ? blame : none)
      const author = { id: '9', name: 'Colleague', username: 'colleague' }
      const position: Position = { baseSha: 'base', headSha: 'head', newLine: 21, newPath: 'src/example.ts', oldLine: 21, oldPath: 'src/example.ts', positionType: 'text', startSha: 'start' }
      const thread: Discussion = { id: 't1', individualNote: false, notes: [{ author, body: 'Why?', createdAt: '2026-01-01T00:00:00.000Z', id: 'n1', position, resolvable: true, resolved: false, system: false }] }
      const { container } = render(<Harness diffs={[makeDiff('@@ -1,3 +1,3 @@\n a\n b\n c\n@@ -20,4 +20,4 @@\n d\n e\n f\n-g\n+h')]} discussions={[thread]} fileSource={{ beforeSha: 'base-sha', projectId: '15', sessionId: 's1', sha: 'head-sha' }} />)
      if (screen.getByRole('button', { name: 'Blame' }).getAttribute('aria-pressed') !== 'true') fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
      const runs = (side?: string) => Array.from(container.querySelectorAll<HTMLElement>(`[data-blame-cell]${side ? `[data-side="${side}"]` : ''}`), (cell) => cell.dataset.run)
      fireEvent.click(screen.getByRole('button', { name: '統合表示' }))
      // The comment is below the second line of the second hunk, and one commit wrote every line.
      expect(runs()).toEqual(['author', 'date', 'rest', 'author', 'date', 'author', 'date', 'rest'])
      fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))
      for (const side of ['old', 'new']) expect(runs(side)).toEqual(['author', 'date', 'rest', 'author', 'date', 'author', 'date'])
    })

    /** Without the Blame column: a removed line 1, an added line 1, and an unchanged line that moved from 2 to 3. */
    const withoutBlame = (split = false) => {
      const none = { data: null, error: null, loading: false, refresh: vi.fn() }
      queryMock.mockImplementation(() => none)
      const { container } = render(<Harness diffs={[makeDiff('@@ -1,2 +1,3 @@\n-old\n+new\n+more\n same')]} fileSource={{ beforeSha: 'base-sha', projectId: '15', sessionId: 's1', sha: 'head-sha' }} />)
      if (screen.getByRole('button', { name: 'Blame' }).getAttribute('aria-pressed') === 'true') fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
      fireEvent.click(screen.getByRole('button', { name: split ? '左右に並べて比較' : '統合表示' }))
      return container
    }
    const marked = (container: Element) => Array.from(container.querySelectorAll('[data-marked="true"]'), (cell) => cell.textContent?.replace('+', ''))

    it('opens from a line number without Blame, and marks the lines it is about', () => {
      const container = withoutBlame()
      fireEvent.click(screen.getByRole('button', { name: '2行目の経緯' }), { detail: 1 })
      expect(screen.getByRole('region', { name: '1〜2行目の経緯' })).toBeInTheDocument()
      expect(marked(container)).toEqual(['1', '2'])
      expect(container.querySelector('[data-blame-cell]')).toBeNull()
      // An unchanged line has one origin, that of the new side, on both of its numbers.
      const number = screen.getByRole('button', { name: '3行目の経緯' })
      expect(number).toHaveTextContent('3')
      fireEvent.click(number.previousElementSibling!, { detail: 1 })
      expect(screen.getByRole('region', { name: '3行目の経緯' })).toBeInTheDocument()
      expect(marked(container)).toEqual(['2', '3'])
      // An added line has no old number to press.
      fireEvent.click(screen.getByRole('button', { name: '1行目の経緯' }).previousElementSibling!, { detail: 1 })
      expect(screen.getByRole('region', { name: '3行目の経緯' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '変更前の1行目の経緯' }), { detail: 1 })
      expect(screen.getByRole('region', { name: '変更前の1行目の経緯' })).toBeInTheDocument()
      expect(marked(container)).toEqual(['1'])
    })

    it('opens with B for the line that has the keyboard, on its own side, and gives the keyboard back', () => {
      const container = withoutBlame(true)
      const [oldAction, newAction] = Array.from(container.querySelectorAll<HTMLElement>('[data-line-action]'))
      oldAction.focus()
      fireEvent.keyDown(oldAction, { key: 'b' })
      expect(screen.getByRole('region', { name: '変更前の1行目の経緯' })).toHaveFocus()
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      expect(oldAction).toHaveFocus()
      newAction.focus()
      fireEvent.keyDown(newAction, { key: 'b' })
      expect(screen.getByRole('region', { name: '1〜2行目の経緯' })).toHaveFocus()
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      // A clicked row has the keyboard too. Holding the key does not go on switching between the group and the line.
      const row = container.querySelector<HTMLElement>('[data-diff-row]')!
      row.focus()
      fireEvent.keyDown(row, { key: 'b', repeat: true })
      expect(panel()).not.toBeInTheDocument()
      fireEvent.keyDown(row, { key: 'b' })
      expect(panel()).toHaveFocus()
    })

    it('follows removed lines from their marker in the whole file', () => {
      queryMock.mockImplementation(() => ({ data: null, error: null, loading: false, refresh: vi.fn() }))
      render(<Harness diffs={[makeDiff('@@ -1,3 +1,2 @@\n-old\n-older\n+new\n same')]} fileContent={'new\nsame\n'} fileSource={{ beforeSha: 'base-sha', projectId: '15', sessionId: 's1', sha: 'head-sha' }} />)
      fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
      const marker = screen.getByRole('button', { name: '変更前の1〜2行目の経緯' })
      fireEvent.click(marker, { detail: 1 })
      expect(screen.getByRole('region', { name: '変更前の1〜2行目の経緯' })).toBeInTheDocument()
      expect(marker).toHaveAttribute('aria-current', 'true')
      fireEvent.click(screen.getByRole('button', { name: '2行目の経緯' }), { detail: 1 })
      expect(screen.getByRole('region', { name: '2行目の経緯' })).toBeInTheDocument()
      expect(marker).not.toHaveAttribute('aria-current')
      fireEvent.keyDown(screen.getByTestId('file-deletion'), { key: 'b' })
      expect(screen.getByRole('region', { name: '変更前の1〜2行目の経緯' })).toBeInTheDocument()
    })

    it('leaves the line numbers alone where no history can be read', () => {
      queryMock.mockImplementation(() => ({ data: null, error: null, loading: false, refresh: vi.fn() }))
      const { container, unmount } = render(<Harness diffs={[makeDiff(change)]} />)
      expect(container.querySelector('[data-diff-row]')).toBeInTheDocument()
      expect(container.querySelector('[data-origin]')).toBeNull()
      unmount()
      // Without the version before the change, only the new lines have a history.
      render(<Harness diffs={[makeDiff('@@ -1 +1 @@\n-old\n+new')]} fileSource={{ projectId: '15', sessionId: 's1', sha: 'head-sha' }} />)
      expect(screen.getByRole('button', { name: '1行目の経緯' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '変更前の1行目の経緯' })).not.toBeInTheDocument()
    })

    it('takes the place of the table of contents, whose button closes it', () => {
      openOrigin()
      expect(screen.queryByRole('navigation', { name: '目次' })).not.toBeInTheDocument()
      fireEvent.click(screen.getAllByRole('button', { name: 'このファイルの目次を表示' })[0])
      expect(panel()).not.toBeInTheDocument()
      expect(screen.getByRole('navigation', { name: '目次' })).toBeInTheDocument()
    })
  })

  it('keeps a path starting with a symbol in order while its start is cut', () => {
    const { container } = render(<Harness diffs={[makeDiff(change, '.gitlab-ci.yml')]} />)
    const isolate = container.querySelector('bdi')
    expect(isolate).toHaveAttribute('dir', 'ltr')
    expect(isolate).toHaveTextContent('.gitlab-ci.yml')
    expect(screen.getByRole('group', { name: '差分とファイル全体の切り替え' })).toBeInTheDocument()
  })
})

describe('DiffViewer unchanged lines', () => {
  // Hunk 2 sits one line lower on the new side, so hidden lines differ by one between sides.
  const diff = makeDiff('@@ -3,2 +3,3 @@\n a\n-b\n+c\n+c2\n@@ -20,1 +21,2 @@\n d\n+e\n')
  const file = Array.from({ length: 22 }, (_, index) => ({ 3: 'a', 4: 'c', 5: 'c2', 21: 'd', 22: 'e' } as Record<number, string>)[index + 1] ?? `line ${index + 1}`).join('\n')
  const numbers = (row: Element) => Array.from(row.querySelectorAll('[data-diff-number], [data-split-number]'), (cell) => cell.textContent)

  beforeEach(() => {
    localStorage.clear()
    queryMock.mockReset()
  })

  it('opens hidden lines with the line numbers of both sides', () => {
    render(<Harness diffs={[diff]} fileContent={file} />)
    fireEvent.click(screen.getByRole('button', { name: '変更のない15行を表示' }))
    const opened = screen.getAllByTestId('diff-opened-line')
    expect(opened).toHaveLength(15)
    expect(numbers(opened[0])).toEqual(['5', '6'])
    expect(opened[0]).toHaveTextContent('line 6')
    expect(numbers(opened[14])).toEqual(['19', '20'])
    expect(screen.queryByRole('button', { name: '変更のない15行を表示' })).not.toBeInTheDocument()
    // Opened lines are not part of the diff's lines.
    expect(screen.getAllByTestId('diff-line')).toHaveLength(6)

    fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))
    fireEvent.click(screen.getByRole('button', { name: '変更のない2行を表示' }))
    const split = screen.getAllByTestId('diff-opened-line')
    expect(split).toHaveLength(17)
    expect(numbers(split[0])).toEqual(['1', '1'])
    expect(Array.from(split[0].querySelectorAll('[data-split-code]'), (cell) => cell.textContent)).toEqual(['line 1', 'line 1'])
    localStorage.removeItem('gitlab-desktop:device:diff-layout')
  })

  it('keeps the row with a short error when the file does not match the diff', () => {
    render(<Harness diffs={[diff]} fileContent={file.replace('\nd\n', '\nchanged\n')} />)
    fireEvent.click(screen.getByRole('button', { name: '変更のない15行を表示' }))
    expect(screen.getByText('ファイルの内容が差分と一致しないため表示できません。')).toBeInTheDocument()
    expect(screen.getByText('⋯ 変更のない15行')).toBeInTheDocument()
    expect(screen.queryByTestId('diff-opened-line')).not.toBeInTheDocument()
  })

  it('opens a long gap one bounded step at a time', () => {
    const long = makeDiff('@@ -1 +1 @@\n-a\n+b\n@@ -1000 +1000 @@\n x\n')
    const content = Array.from({ length: 1000 }, (_, index) => index === 0 ? 'b' : index === 999 ? 'x' : `line ${index + 1}`).join('\n')
    render(<Harness diffs={[long]} fileContent={content} />)
    fireEvent.click(screen.getByRole('button', { name: '変更のない998行を表示' }))
    expect(screen.getAllByTestId('diff-opened-line')).toHaveLength(600)
    fireEvent.click(screen.getByRole('button', { name: '変更のない398行を表示' }))
    expect(screen.getAllByTestId('diff-opened-line')).toHaveLength(998)
  })

  const author = { id: '9', name: 'Colleague', username: 'colleague' }
  const commentAt = (id: string, position: Partial<Position>): Discussion => ({ id, individualNote: false, notes: [{ author, body: `${id} text`, createdAt: '2026-01-01T00:00:00.000Z', id: `${id}-note`, position: { baseSha: 'base', headSha: 'head', newPath: 'src/example.ts', oldPath: 'src/example.ts', positionType: 'text', startSha: 'start', ...position }, resolvable: true, resolved: false, system: false }] })
  const threadOf = (id: string) => document.querySelector<HTMLElement>(`[data-diff-thread="${id}"]`)
  /** The new-side number of the line a thread is under. */
  const lineAbove = (id: string) => {
    const row = threadOf(id)?.closest('[data-diff-threads]')?.previousElementSibling
    return row?.matches('[data-opened]') ? numbers(row)[1] : null
  }

  it('opens the lines around a comment between two hunks, and leaves the rest closed', () => {
    render(<Harness diffs={[diff]} discussions={[commentAt('middle', { newLine: 12, oldLine: 11 }), commentAt('near', { newLine: 14, oldLine: 13 })]} fileContent={file} />)
    // 9 to 17: three lines on each side of the two comments.
    expect(screen.getAllByTestId('diff-opened-line').map((row) => numbers(row)[1])).toEqual(['9', '10', '11', '12', '13', '14', '15', '16', '17'])
    expect(lineAbove('middle')).toBe('12')
    expect(lineAbove('near')).toBe('14')
    fireEvent.click(screen.getAllByRole('button', { name: '変更のない3行を表示' })[0])
    expect(screen.getAllByTestId('diff-opened-line').slice(0, 3).map((row) => numbers(row))).toEqual([['5', '6'], ['6', '7'], ['7', '8']])
    expect(screen.getAllByRole('button', { name: '変更のない3行を表示' })).toHaveLength(1)
  })

  it('shows a comment between two hunks also while its lines cannot be read', () => {
    render(<Harness diffs={[diff]} discussions={[commentAt('middle', { newLine: 12, oldLine: 11 })]} />)
    expect(threadOf('middle')).toHaveTextContent('middle text')
    expect(threadOf('middle')).toHaveTextContent('12行目へのコメント')
    expect(screen.queryByTestId('diff-opened-line')).not.toBeInTheDocument()
  })

  it('opens the lines after the last hunk, and offers none where the file ends', () => {
    const tail = makeDiff('@@ -1,4 +1,4 @@\n-a\n+b\n one\n two\n three\n')
    const content = ['b', 'one', 'two', 'three', 'four', 'five'].join('\n')
    const { unmount } = render(<Harness diffs={[tail]} fileContent={content} />)
    fireEvent.click(screen.getByRole('button', { name: '変更のない2行を表示' }))
    expect(screen.getAllByTestId('diff-opened-line').map((row) => row.textContent)).toEqual(['55  four', '66  five'])
    unmount()
    // All of it is in the hunk already.
    const { unmount: unmountShort } = render(<Harness diffs={[tail]} fileContent={content.split('\n').slice(0, 4).join('\n')} />)
    expect(screen.queryByRole('button', { name: /^変更のない/u })).not.toBeInTheDocument()
    unmountShort()
    // Git shows three lines after a change where the file has them.
    render(<Harness diffs={[makeDiff('@@ -1,2 +1,2 @@\n-a\n+b\n one\n')]} fileContent={content} />)
    expect(screen.queryByRole('button', { name: /^変更のない/u })).not.toBeInTheDocument()
  })

  it('reads the file for the lines after the last hunk only when they are asked for, or hold a comment', () => {
    const tail = makeDiff('@@ -1,4 +1,4 @@\n-a\n+b\n one\n two\n three\n')
    const content = ['b', 'one', 'two', 'three', ...Array.from({ length: 20 }, (_, index) => `line ${index + 5}`)].join('\n')
    const reads: unknown[] = []
    queryMock.mockImplementation((_session: string, query: { kind: string } | null) => {
      if (query?.kind === 'file') reads.push(query)
      return { data: query?.kind === 'file' ? { content } : undefined, error: null, loading: false, refreshing: false, refresh: vi.fn(), snapshot: null, stale: false }
    })
    const source = { projectId: '15', sessionId: 's1', sha: 'head-sha' }
    const { unmount } = render(<Harness diffs={[tail]} fileSource={source} />)
    expect(reads).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'この後の行を表示' }))
    expect(screen.getAllByTestId('diff-opened-line')).toHaveLength(20)
    expect(screen.queryByRole('button', { name: 'この後の行を表示' })).not.toBeInTheDocument()
    unmount()

    render(<Harness diffs={[tail]} discussions={[commentAt('below', { newLine: 10, oldLine: 10 }), commentAt('gone', { newLine: 40, oldLine: 40 })]} fileSource={source} />)
    expect(screen.getAllByTestId('diff-opened-line').map((row) => numbers(row)[1])).toEqual(['7', '8', '9', '10', '11', '12', '13'])
    expect(lineAbove('below')).toBe('10')
    expect(screen.getByRole('button', { name: '変更のない2行を表示' })).toBeInTheDocument()
    // The file has no such line, which leaves the comment without code rather than out of sight.
    expect(threadOf('gone')).toHaveTextContent('40行目へのコメント')
  })

  it('names the author again in the Blame column below a comment between two hunks', () => {
    const tail = makeDiff('@@ -1,4 +1,4 @@\n-a\n+b\n one\n two\n three\n')
    const content = ['b', 'one', 'two', 'three', ...Array.from({ length: 20 }, (_, index) => `line ${index + 5}`)].join('\n')
    const result = (data: unknown) => ({ data, error: null, loading: false, refreshing: false, refresh: vi.fn(), snapshot: null, stale: false })
    const fileResult = result({ content })
    const blame = result([{ authorName: 'Alice', commitId: 'e'.repeat(40), committedAt: '2026-09-01T10:00:00Z', lines: Array.from({ length: 80 }, () => 'x'), title: 'Add' }])
    const none = result(null)
    queryMock.mockImplementation((_session: string, query: { kind: string } | null) => query?.kind === 'file' ? fileResult : query?.kind === 'blame' ? blame : none)
    render(<Harness diffs={[tail]} discussions={[commentAt('below', { newLine: 10, oldLine: 10 })]} fileSource={{ beforeSha: 'base-sha', projectId: '15', sessionId: 's1', sha: 'head-sha' }} />)
    if (screen.getByRole('button', { name: 'Blame' }).getAttribute('aria-pressed') !== 'true') fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
    const runs = (side: string) => screen.getAllByTestId('diff-opened-line').map((row) => row.querySelector<HTMLElement>(`[data-blame-cell][data-side="${side}"]`)?.dataset.run)
    fireEvent.click(screen.getByRole('button', { name: '統合表示' }))
    // Lines 7 to 13 are open around the comment on line 10.
    expect(runs('new')).toEqual(['author', 'date', 'rest', 'rest', 'author', 'date', 'rest'])
    fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))
    for (const side of ['old', 'new']) expect(runs(side)).toEqual(['author', 'date', 'rest', 'rest', 'author', 'date', 'rest'])
  })

  it('shows the comments on the whole file above its first line', () => {
    const { container } = render(<Harness diffs={[diff]} discussions={[commentAt('line', { newLine: 4 }), commentAt('whole', { positionType: 'file' }), commentAt('old', { headSha: 'before', positionType: 'file' })]} fileContent={file} />)
    const whole = threadOf('whole')!
    expect(whole).toHaveTextContent('ファイルへのコメント')
    expect(whole.compareDocumentPosition(container.querySelector('[data-diff-rows]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(threadOf('line')?.closest('[data-diff-rows]')).not.toBeNull()
    expect(threadOf('line')).not.toHaveTextContent('行目へのコメント')
    // One on an older version is counted with the line comments of older versions.
    expect(threadOf('old')).toBeNull()
    expect(screen.getByText(/古い版へのコメント1件/u)).toBeInTheDocument()
  })

  it('shows the comments on an image above it', () => {
    render(<Harness diffs={[makeDiff('', 'docs/logo.png')]} discussions={[commentAt('image', { newPath: 'docs/logo.png', oldPath: 'docs/logo.png', positionType: 'file' })]} />)
    expect(threadOf('image')).toHaveTextContent('image text')
  })

  it('goes to a followed comment that is on the file or between two hunks', () => {
    const scrolled: string[] = []
    const focus = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) { scrolled.push(this.dataset.diffThread ?? '') })
    const discussions = [commentAt('middle', { newLine: 12, oldLine: 11 }), commentAt('whole', { positionType: 'file' })]
    const view = (selectedPosition: Position) => <DiffViewer discussionHeadSha="head" diffs={[diff]} discussions={discussions} fileContent={file} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile="src/example.ts" selectedPosition={selectedPosition} view="diff" />
    const positionOf = (index: number) => ({ ...discussions[index].notes[0].position! })
    const { rerender } = render(view(positionOf(0)))
    expect(scrolled).toEqual(['middle'])
    rerender(view(positionOf(1)))
    expect(scrolled).toEqual(['middle', 'whole'])
    focus.mockRestore()
  })

  it('reads the file on demand with the whole-file query and keeps the row when that fails', () => {
    const refresh = vi.fn()
    const state = (data: unknown, error: unknown) => ({ data, error, loading: false, refreshing: false, refresh, snapshot: null, stale: false })
    // A disabled (null) query, as the closed Blame's, has no data. A new answer renders the
    // components that read the query again, as React Query does, not the whole tree.
    const listeners = new Set<() => void>()
    let version = 0
    const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
    const answer = (data: unknown, error: unknown) => {
      queryMock.mockImplementation((_session: string, query: unknown) => {
        useSyncExternalStore(subscribe, () => version)
        return query ? state(data, error) : state(undefined, null)
      })
      version += 1
      listeners.forEach((listener) => listener())
    }
    answer(null, { message: 'offline' })
    render(<Harness diffs={[diff]} fileSource={{ projectId: '15', sessionId: 's1', sha: 'head-sha' }} />)
    // Only the closed Blame's disabled queries are asked for before the row is opened.
    expect(queryMock.mock.calls.every(([, query]) => query === null)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: '変更のない15行を表示' }))
    expect(queryMock).toHaveBeenLastCalledWith('s1', { kind: 'file', path: 'src/example.ts', projectId: '15', sha: 'head-sha' })
    // Same key order as the whole-file view's query, so both share one cache entry.
    expect(JSON.stringify(queryMock.mock.lastCall?.[1])).toBe(JSON.stringify({ kind: 'file', path: 'src/example.ts', projectId: '15', sha: 'head-sha' }))
    expect(screen.getByText('ファイルを取得できなかったため表示できません。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '変更のない15行を表示' }))
    expect(refresh).toHaveBeenCalled()

    act(() => answer({ content: file }, null))
    expect(screen.getAllByTestId('diff-opened-line')).toHaveLength(15)
  })

  it('leaves the row closed when the file cannot be read', () => {
    render(<Harness diffs={[diff]} />)
    expect(screen.getByText('⋯ 変更のない15行')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /変更のない.*行を表示/u })).not.toBeInTheDocument()
  })
})
