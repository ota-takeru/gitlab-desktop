import { ScrollContext } from '../../ui/useScrollElement'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Diff, Position } from '../../types/gitlab'
import { DiffViewer } from './DiffViewer'
import { FullFileView } from './FullFileView'
import { MarkdownDiffPreview } from './MarkdownDiffPreview'
import { parseDiff } from './diffParser'
import { DiffShownPlacesContext, type ShownPlace } from './diffViewPrefs'
import { ScreenActiveContext } from '../../app/stack/context'

function parsed(oldPath: string, diff: string) {
  const result = parseDiff(diff, oldPath, oldPath)
  expect(result.status).toBe('valid')
  return result.lines
}

const fileRow = (line: number) => screen.queryAllByTestId('file-line').find((row) => row.dataset.fileLine === String(line))

/**
 * A 1,400-line file opened at its change on line 1201 renders, in pieces of 50 lines, the piece of that line
 * (1201-1250) with one on each side (1151-1300) and the first pieces, rendered before the view is known; the
 * lines between are not in the page, and the file is not split into pages.
 */
function expectWindowAround1201() {
  expect(fileRow(1201)).toHaveAttribute('data-change', 'add')
  expect(fileRow(1201)).toHaveTextContent('NEW')
  expect(screen.getAllByTestId('file-deletion').map((deletion) => deletion.querySelector('pre')?.textContent)).toContain('OLD')
  expect(fileRow(1151)).toBeDefined()
  expect(fileRow(1300)).toBeDefined()
  expect(fileRow(1150)).toBeUndefined()
  expect(fileRow(1301)).toBeUndefined()
  expect(screen.queryByText(/1400行/u)).not.toBeInTheDocument()
}

describe('full-file wrapping', () => {
  it('keeps long lines on one line with sticky numbers when wrapping is off', () => {
    const { container, rerender } = render(<FullFileView content={'const a = 1\n'} language="typescript" loading={false} path="a.ts" />)
    const code = () => container.querySelector<HTMLElement>('[data-testid="file-line"] [data-file-code]')!
    expect(getComputedStyle(code()).whiteSpace).toBe('pre-wrap')
    rerender(<FullFileView content={'const a = 1\n'} language="typescript" loading={false} path="a.ts" wrap={false} />)
    expect(getComputedStyle(code()).whiteSpace).toBe('pre')
    expect(getComputedStyle(container.querySelector('[data-file-number]')!).position).toBe('sticky')
  })

  it('shows the source of a rendered file when the caller keeps that choice', () => {
    const onShowSourceChange = vi.fn()
    render(<FullFileView content={'# Title\n'} language="markdown" loading={false} onShowSourceChange={onShowSourceChange} path="a.md" showSource />)
    expect(screen.getAllByTestId('file-line')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Markdownをレンダリング' }))
    expect(onShowSourceChange).toHaveBeenCalledWith(false)
  })
})

describe('a Markdown change in the preview and in the whole file', () => {
  const file = [
    '# Guide', '', 'First line,', 'old text', 'and the rest.', '', '1. one', '2. two', '3. three', '   - kept', '   - old child', '',
    'Kept.', '', '- gone', '', 'Gone too.', '', 'End.', '',
  ]
  const diff = ['@@ -1,19 +1,22 @@', ...[
    ' # Guide', ' ', ' First line,', '-old text', '+new text', ' and the rest.', ' ', ' 1. one', '-2. two', '+2. TWO', ' 3. three', '    - kept', '-   - old child', '+   - new child', ' ',
    ' Kept.', ' ', '-- gone', ' ', '-Gone too.', '+New here.', '+', '+> quoted', '+', '+- new', ' ', ' End.', ''].slice(0, -1)].join('\n') + '\n'
  const lines = parsed('docs/guide.md', diff)
  const content = lines.filter((line) => line.kind !== 'remove').map((line) => `${line.text}\n`).join('')
  const bands = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('section[data-change]')].map((band) => ({ label: band.getAttribute('aria-label'), text: band.firstElementChild!.textContent!.replace(/\s+/gu, ' ').trim() }))

  it('is divided, filled and numbered the same', () => {
    expect(lines.filter((line) => line.kind !== 'add').map((line) => line.text)).toEqual(file.slice(0, -1))
    const preview = render(<MarkdownDiffPreview layout="unified" lines={lines} source={{ content, diffLines: lines }} />)
    const shown = bands(preview.container)
    preview.unmount()
    const whole = render(<FullFileView content={content} diffLines={lines} language="markdown" loading={false} path="docs/guide.md" />)
    expect(bands(whole.container)).toEqual(shown)
    expect(shown).toEqual([
      { label: '削除 4行目', text: 'First line, old text and the rest.' }, { label: '追加 4行目', text: 'First line, new text and the rest.' },
      { label: '削除 8行目', text: 'two' }, { label: '追加 8行目', text: 'TWO' },
      { label: '削除 11行目', text: 'old child' }, { label: '追加 11行目', text: 'new child' },
      { label: '削除 15〜17行目', text: 'gone Gone too.' }, { label: '追加 16〜20行目', text: 'New here. quoted new' },
    ])
  })

  it('keeps the lists it is in going in the whole file', () => {
    const { container } = render(<FullFileView content={content} diffLines={lines} language="markdown" loading={false} path="docs/guide.md" />)
    const numbered = [...container.querySelectorAll('ol')].map((list) => [list.getAttribute('start') ?? '1', list.textContent!.replace(/\s+/gu, ' ').trim()])
    // Each version of an item keeps its number, and an item parted from its start is not counted again.
    expect(numbered).toEqual([['1', 'one'], ['2', 'two'], ['2', 'TWO'], ['3', 'three kept'], ['3', 'old child'], ['3', 'new child']])
    expect(container.querySelectorAll('ol > li[data-continued]')).toHaveLength(2)
  })

  it('marks the changed rows and lines of a table and a code block in place', () => {
    const before = ['| A | B |', '| - | - |', '| one | 1 |', '| two | 2 |', '| three | 3 |', '', '```ts', 'const a = 1', 'const b = 2', 'const c = 3', '```']
    const table = parsed('docs/guide.md', `@@ -1,11 +1,11 @@\n${before.flatMap((line, index) => index === 3 ? [`-${line}`, '+| two | 22 |'] : index === 8 ? [`-${line}`, '+const b = 22'] : [` ${line}`]).join('\n')}\n`)
    const { container } = render(<FullFileView content={table.filter((line) => line.kind !== 'remove').map((line) => line.text).join('\n')} diffLines={table} language="markdown" loading={false} path="docs/guide.md" />)
    expect(container.querySelector('section[data-change]')).toBeNull()
    expect([...container.querySelectorAll('tr')].map((row) => [row.dataset.change, row.textContent, row.title])).toEqual([
      [undefined, 'AB', ''], [undefined, 'one1', ''], ['remove', 'two2', '旧版の4行目を削除'], ['add', 'two22', '4行目を追加'], [undefined, 'three3', ''],
    ])
    expect(container.querySelector('pre')!.textContent).toBe('const a = 1\nconst b = 2\nconst b = 22\nconst c = 3\n')
    expect([...container.querySelectorAll('pre [data-change]')].map((line) => [line.tagName, line.textContent])).toEqual([['DEL', 'const b = 2\n'], ['INS', 'const b = 22\n']])
  })

  it('shows the source of a change that draws nothing', () => {
    const link = parsed('docs/guide.md', '@@ -1,3 +1,3 @@\n See the [guide].\n \n-[guide]: https://gitlab.example/old\n+[guide]: https://gitlab.example/new\n')
    const next = 'See the [guide].\n\n[guide]: https://gitlab.example/new\n'
    const preview = render(<MarkdownDiffPreview layout="unified" lines={link} source={{ content: next, diffLines: link }} />)
    const shown = bands(preview.container)
    preview.unmount()
    const whole = render(<FullFileView content={next} diffLines={link} language="markdown" loading={false} path="docs/guide.md" />)
    expect(shown).toEqual([{ label: '削除 3行目', text: '[guide]: https://gitlab.example/old' }, { label: '追加 3行目', text: '[guide]: https://gitlab.example/new' }])
    expect(bands(whole.container)).toEqual(shown)
    expect(screen.getByRole('link', { name: 'guide' })).toHaveAttribute('href', 'https://gitlab.example/new')
  })
})

describe('full-file diff context', () => {
  it('keeps rendered Markdown, highlights added text and shows old deletions at the edit', () => {
    const content = '# Guide\n\n## **New section**\n\nKeep this paragraph\n\n## Other section\n\nUnchanged'
    const lines = parsed('docs/guide.md', '@@ -3,1 +3,1 @@\n-## Old section\n+## **New section**\n')
    render(<FullFileView content={content} diffLines={lines} language="markdown" loading={false} path="docs/guide.md" targetLine={3} />)
    const area = screen.getByLabelText('Markdownプレビュー')
    const added = within(area).getByRole('heading', { name: 'New section' })
    expect(added.closest('[data-change]')).toHaveAttribute('data-change', 'add')
    const old = within(area).getByRole('heading', { name: 'Old section' })
    expect(old.closest('[data-change]')).toHaveAttribute('data-change', 'remove')
    expect(within(area).getByText('Unchanged')).toBeInTheDocument()
    expect(within(area).queryByTestId('file-line')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
    const highlightedLine = screen.getAllByTestId('file-line').find((line) => line.getAttribute('data-file-line') === '3')
    expect(highlightedLine).toHaveAttribute('data-change', 'add')
    expect(highlightedLine).toHaveTextContent('## **New section**')
    expect(screen.getByTestId('file-deletion')).toHaveTextContent('## Old section')
  })

  it('renders an HTML file in a frame without scripts and switches to its source', () => {
    const content = '<h1>Title</h1>\n<script>alert(1)</script>'
    render(<FullFileView content={content} language="html" loading={false} path="site/index.HTML" />)
    const frame = screen.getByTitle('HTMLプレビュー')
    expect(frame.tagName).toBe('IFRAME')
    expect(frame).toHaveAttribute('sandbox', '')
    expect(frame).toHaveAttribute('srcdoc', content)
    expect(screen.queryByTestId('file-line')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'HTMLのソースを表示' }))
    expect(screen.queryByTitle('HTMLプレビュー')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('file-line')[0]).toHaveTextContent('<h1>Title</h1>')
    fireEvent.click(screen.getByRole('button', { name: 'HTMLをレンダリング' }))
    expect(screen.getByTitle('HTMLプレビュー')).toBeInTheDocument()
  })

  it('opens a long source file at the changed line with the rows around it, not the whole file, and marks the change', () => {
    const code = Array.from({ length: 1400 }, (_, i) => i === 1200 ? 'NEW' : `line ${i + 1}`).join('\n')
    const lines = parsed('src/large.ts', '@@ -1201 +1201 @@\n-OLD\n+NEW\n')
    const host = document.createElement('div')
    document.body.append(host)
    render(<ScrollContext value={{ current: host }}><FullFileView content={code} diffLines={lines} language="typescript" loading={false} path="src/large.ts" targetLine={1201} /></ScrollContext>, { container: host })
    expectWindowAround1201()
    host.remove()
  })

  it('follows the hunk actually visible when two distant changes are shown', () => {
    const diff: Diff = {
      oldPath: 'src/large.ts', newPath: 'src/large.ts', newFile: false, deletedFile: false, renamedFile: false, collapsed: false, tooLarge: false,
      diff: '@@ -10 +10 @@\n-old10\n+new10\n@@ -1201 +1201 @@\n-OLD\n+NEW\n',
    }
    const content = Array.from({ length: 1400 }, (_, i) => i === 9 ? 'new10' : i === 1200 ? 'NEW' : `line ${i + 1}`).join('\n')
    function Harness() {
      const [view, setView] = useState<'diff' | 'file'>('diff')
      return <DiffViewer diffs={[diff]} fileContent={content} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={setView} selectedFile={diff.newPath} selectedPosition={undefined} view={view} />
    }
    const view = render(<Harness />)
    const marks = Array.from(view.container.querySelectorAll<HTMLElement>('[data-file-anchor]'))
    expect(marks.map((node) => node.dataset.fileAnchor)).toEqual(['10', '1201'])
    const rect = (top: number, bottom: number): DOMRect => ({
      top, bottom, left: 0, right: 100, x: 0, y: top, width: 100, height: bottom - top, toJSON: () => ({}),
    })
    vi.spyOn(view.container.querySelector<HTMLElement>('[data-diff-body]')!, 'getBoundingClientRect').mockReturnValue(rect(0, 700))
    vi.spyOn(marks[0], 'getBoundingClientRect').mockReturnValue(rect(-700, -680))
    vi.spyOn(marks[1], 'getBoundingClientRect').mockReturnValue(rect(120, 145))
    fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
    // At line 1201, the change on screen, not line 10 above it.
    expectWindowAround1201()
    vi.restoreAllMocks()
  })

  it('does not imply stale or inconsistent diff annotations are accurate', () => {
    const lines = parsed('src/code.ts', '@@ -1 +1 @@\n-old\n+expected\n')
    render(<FullFileView content={'different'} diffLines={lines} language="typescript" loading={false} targetLine={1} />)
    expect(screen.getByRole('status')).toHaveTextContent('差分の行が一致しない')
    expect(screen.getByTestId('file-line')).not.toHaveAttribute('data-change')
    expect(screen.queryByTestId('file-deletion')).not.toBeInTheDocument()
  })

  it('switches from a distant changed hunk to its place in the whole file and returns to the diff', () => {
    const diff: Diff = { oldPath: 'src/large.ts', newPath: 'src/large.ts', diff: '@@ -1201 +1201 @@\n-OLD\n+NEW\n', newFile: false, deletedFile: false, renamedFile: false, collapsed: false, tooLarge: false }
    const content = Array.from({ length: 1400 }, (_, i) => i === 1200 ? 'NEW' : `line ${i+1}`).join('\n')
    function Harness() {
      const [view, setView] = useState<'diff' | 'file'>('diff')
      return <DiffViewer diffs={[diff]} fileContent={content} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={setView} selectedFile={diff.newPath} selectedPosition={undefined} view={view} />
    }
    render(<Harness />)
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
    expectWindowAround1201()
    fireEvent.click(screen.getByRole('button', { name: /^差分$/u }))
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
  })

  describe('keeping the line on screen', () => {
    // jsdom has no layout: whole-file lines are 20px apart, rendered blocks 40px and diff rows 30px, inside one scrolling box.
    // The box itself stays at the top of the window, 700px high, whatever it is scrolled to; the elements that hold the
    // lines, such as the pieces of a windowed list, have no height of their own here.
    let scroller: HTMLDivElement
    const fileBody = () => scroller.querySelector<HTMLDivElement>('[data-diff-body]') ?? scroller
    beforeEach(() => {
      scroller = document.createElement('div')
      scroller.style.overflowY = 'auto'
      Object.defineProperty(scroller, 'scrollHeight', { value: 100_000 })
      Object.defineProperty(scroller, 'clientHeight', { value: 700 })
      Object.defineProperty(scroller, 'scrollTop', { value: 400, writable: true })
      document.body.appendChild(scroller)
      const box = (top: number, height: number) => ({ bottom: top + height, height, left: 0, right: 0, top, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this === scroller || this === fileBody()) return box(0, 700)
        const { fileAnchor, fileLine, sourceStart } = this.dataset
        if (!fileLine && !sourceStart && !fileAnchor) return box(0, 0)
        return box((fileLine ? Number(fileLine) * 20 : sourceStart ? Number(sourceStart) * 40 : Number(fileAnchor) * 30) - fileBody().scrollTop, 20)
      })
      Element.prototype.scrollIntoView = vi.fn()
    })
    afterEach(() => {
      vi.restoreAllMocks()
      scroller.remove()
      delete (Element.prototype as Partial<Element>).scrollIntoView
    })

    it('keeps the Markdown block or source line at the top in place when switching between them', () => {
      const content = Array.from({ length: 30 }, (_, index) => `para ${index * 2 + 1}`).join('\n\n')
      const lines = parsed('docs/guide.md', '@@ -1 +1 @@\n-old\n+para 1\n')
      render(<ScrollContext value={{ current: scroller }}><FullFileView content={content} diffLines={lines} language="markdown" loading={false} path="docs/guide.md" targetLine={1} /></ScrollContext>, { container: scroller })
      scroller.scrollTop = 400
      vi.mocked(Element.prototype.scrollIntoView).mockClear()

      // Block 11 is the first one below the top (at 40px); its source line goes to the same place.
      fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
      expect(scroller.scrollTop).toBe(180)
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
      // Source line 9 is now at the top; the rendered paragraph of line 9 takes its place.
      fireEvent.click(screen.getByRole('button', { name: 'Markdownをレンダリング' }))
      expect(scroller.scrollTop).toBe(360)
    })

    it('keeps the place in rendered Markdown that has no diff marks or Blame', () => {
      const content = Array.from({ length: 30 }, (_, index) => `para ${index * 2 + 1}`).join('\n\n')
      render(<ScrollContext value={{ current: scroller }}><FullFileView content={content} language="markdown" loading={false} path="README.md" /></ScrollContext>, { container: scroller })
      expect(screen.getByText('para 11').closest('[data-source-start]')).toHaveAttribute('data-source-start', '11')
      expect(document.querySelector('[data-change]')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
      expect(scroller.scrollTop).toBe(180)
    })

    it('opens the whole file with the diff line shown at the top in the same place', () => {
      const content = Array.from({ length: 60 }, (_, index) => `line ${index + 1}`).join('\n')
      const diff: Diff = { collapsed: false, deletedFile: false, diff: '@@ -18,5 +18,6 @@\n line 18\n line 19\n+line 20\n line 21\n line 22\n line 23\n', newFile: false, newPath: 'src/a.ts', oldPath: 'src/a.ts', renamedFile: false, tooLarge: false }
      function Harness() {
        const [view, setView] = useState<'diff' | 'file'>('diff')
        return <DiffViewer diffs={[diff]} fileContent={content} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={setView} selectedFile="src/a.ts" selectedPosition={undefined} view={view} />
      }
      render(<Harness />, { container: scroller })
      fileBody().scrollTop = 400
      vi.mocked(Element.prototype.scrollIntoView).mockClear()
      // Diff row 18 is the first on screen (at 140px); whole-file line 18 is put there rather than centred.
      fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
      expect(fileBody().scrollTop).toBe(220)
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    })

    it('opens a file chosen again where it was left', () => {
      const diff = (path: string): Diff => ({ collapsed: false, deletedFile: false, diff: '@@ -18,5 +18,6 @@\n line 18\n line 19\n+line 20\n line 21\n line 22\n line 23\n', newFile: false, newPath: path, oldPath: path, renamedFile: false, tooLarge: false })
      const diffs = [diff('src/a.ts'), diff('src/b.ts')]
      let choose: (path: string) => void = () => {}
      function Harness() {
        const [file, setFile] = useState('src/a.ts')
        choose = setFile
        return <DiffViewer diffs={diffs} onComment={vi.fn()} onSelectFile={setFile} onViewChange={vi.fn()} selectedFile={file} selectedPosition={undefined} view="diff" />
      }
      render(<Harness />, { container: scroller })
      fileBody().scrollTop = 400
      // Row 18 of a.ts is at the top (140px) when another file is chosen.
      fireEvent.scroll(fileBody())
      act(() => choose('src/b.ts'))
      fileBody().scrollTop = 0
      fireEvent.scroll(fileBody())
      act(() => choose('src/a.ts'))
      expect(fileBody().scrollTop).toBe(400)
      // b.ts was left at its top, so it opens there.
      act(() => choose('src/b.ts'))
      expect(fileBody().scrollTop).toBe(0)
    })

    it('goes to a followed comment once, and then keeps the place the reader chose', () => {
      const diff = (path: string): Diff => ({ collapsed: false, deletedFile: false, diff: '@@ -18,5 +18,6 @@\n line 18\n line 19\n+line 20\n line 21\n line 22\n line 23\n', newFile: false, newPath: path, oldPath: path, renamedFile: false, tooLarge: false })
      const diffs = [diff('src/a.ts'), diff('src/b.ts')]
      const comment = (): Position => ({ baseSha: 'base', headSha: 'head', newLine: 22, newPath: 'src/a.ts', oldPath: 'src/a.ts', positionType: 'text', startSha: 'start' })
      const view = (file: string, position: Position | undefined, active = true) => <ScreenActiveContext value={active}><DiffViewer diffs={diffs} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile={file} selectedPosition={position} view="diff" /></ScreenActiveContext>
      const followed = comment()
      const { rerender } = render(view('src/b.ts', undefined), { container: scroller })
      fileBody().scrollTop = 250
      fireEvent.scroll(fileBody())
      rerender(view('src/a.ts', followed))
      // Row 22 (at 660px) is put in the middle.
      expect(fileBody().scrollTop).toBe(320)

      fileBody().scrollTop = 400
      fireEvent.scroll(fileBody())
      fireEvent.click(screen.getByRole('button', { hidden: true, name: '空白を無視' }))
      expect(fileBody().scrollTop).toBe(400)
      rerender(view('src/a.ts', followed, false))
      rerender(view('src/a.ts', followed))
      expect(fileBody().scrollTop).toBe(400)
      // Another file opens at its own place, and this one where the reader left it.
      rerender(view('src/b.ts', followed))
      expect(fileBody().scrollTop).toBe(250)
      rerender(view('src/a.ts', followed))
      expect(fileBody().scrollTop).toBe(400)
      // Followed once more, even the same comment is gone to again.
      rerender(view('src/a.ts', comment()))
      expect(fileBody().scrollTop).toBe(320)
    })

    it('opens a file where it was left when its diff is drawn anew for the same revision, but not in another revision', () => {
      const diffs: Diff[] = [{ collapsed: false, deletedFile: false, diff: '@@ -18,5 +18,6 @@\n line 18\n line 19\n+line 20\n line 21\n line 22\n line 23\n', newFile: false, newPath: 'src/a.ts', oldPath: 'src/a.ts', renamedFile: false, tooLarge: false }]
      const places = new Map<string, ShownPlace>()
      let show: (revision: string) => void = () => {}
      function Harness() {
        // A commit, a range or the whole MR is drawn by a new viewer, as the changes tab does.
        const [revision, setRevision] = useState('mr')
        show = setRevision
        return <DiffShownPlacesContext.Provider value={places}><DiffViewer key={revision} diffs={diffs} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} revision={revision} selectedFile="src/a.ts" selectedPosition={undefined} view="diff" /></DiffShownPlacesContext.Provider>
      }
      render(<Harness />, { container: scroller })
      fileBody().scrollTop = 400
      // Row 18 is at the top (140px) of the whole MR's a.ts when a commit is shown.
      fireEvent.scroll(fileBody())
      fileBody().scrollTop = 0
      act(() => show('commit-b'))
      // The commit's a.ts has not been read, so it does not move to the line left in the whole MR.
      expect(fileBody().scrollTop).toBe(0)
      fireEvent.scroll(fileBody())
      act(() => show('mr'))
      expect(fileBody().scrollTop).toBe(400)
      // The commit's a.ts was left at its top, so it opens there again.
      act(() => show('commit-b'))
      expect(fileBody().scrollTop).toBe(0)
    })

    it('does not note the line shown while its tab is left for another one fading in over it', () => {
      const diffs: Diff[] = [{ collapsed: false, deletedFile: false, diff: '@@ -18,5 +18,6 @@\n line 18\n line 19\n+line 20\n line 21\n line 22\n line 23\n', newFile: false, newPath: 'src/a.ts', oldPath: 'src/a.ts', renamedFile: false, tooLarge: false }]
      const places = new Map<string, ShownPlace>()
      const view = (active: boolean) => <DiffShownPlacesContext.Provider value={places}><ScreenActiveContext value={active}><DiffViewer diffs={diffs} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile="src/a.ts" selectedPosition={undefined} view="diff" /></ScreenActiveContext></DiffShownPlacesContext.Provider>
      const { rerender } = render(view(false), { container: scroller })
      // A trailing scroll from a tab that is no longer active must not replace the saved position.
      fireEvent.scroll(fileBody())
      expect(places.size).toBe(0)
      rerender(view(true))
      fireEvent.scroll(fileBody())
      expect(places.size).toBe(1)
    })

    it('returns from the whole file to the diff at the line shown at the top, not the line it opened on', () => {
      const content = Array.from({ length: 60 }, (_, index) => `line ${index + 1}`).join('\n')
      const diff: Diff = { collapsed: false, deletedFile: false, diff: '@@ -18,5 +18,6 @@\n line 18\n line 19\n+line 20\n line 21\n line 22\n line 23\n', newFile: false, newPath: 'src/a.ts', oldPath: 'src/a.ts', renamedFile: false, tooLarge: false }
      function Harness() {
        const [view, setView] = useState<'diff' | 'file'>('file')
        return <DiffViewer diffs={[diff]} fileContent={content} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={setView} selectedFile="src/a.ts" selectedPosition={undefined} view={view} />
      }
      render(<Harness />, { container: scroller })
      fileBody().scrollTop = 400
      // Line 20 is at the top of the whole file; its diff row (at 600px) is brought to the top.
      fireEvent.click(screen.getByRole('button', { name: /^差分$/u }))
      expect(fileBody().scrollTop).toBe(600)
    })
  })
})
