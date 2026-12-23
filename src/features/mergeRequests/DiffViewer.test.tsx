import viewerStyles from './DiffViewer.module.css'
import { scrollController } from '../../ui/scrollController'
import { diffLineId } from './diffShared'
import syntaxStyles from '../../components/syntaxColors.module.css'
import { MaximizeProvider } from '../../app/shell/AppFrame'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { renderWithQueries as render } from '../../test/renderWithQueries'

import type { Diff, Position } from '../../types/gitlab'
import { scopedKey } from '../shared/preferences'
import { DiffViewer } from './DiffViewer'
import { FullFileView } from './FullFileView'
import { setFilesReviewed, type ReviewedFileContext } from './useReviewedFiles'
import { keyMapWrapper } from '../../test/WithKeyMap'

function renderViewer(diff: Diff, options: { appKeys?: (event: KeyboardEvent) => boolean; fileContent?: string | null; selectedPosition?: Position; view?: 'diff' | 'file' } = {}) {
  return render(
    <MaximizeProvider><DiffViewer
      diffs={[diff]}
      fileContent={options.fileContent}
      onComment={vi.fn()}
      onSelectFile={vi.fn()}
      selectedFile={diff.newPath || diff.oldPath}
      selectedPosition={options.selectedPosition}
      view={options.view ?? 'diff'}
      onViewChange={vi.fn()}
    /></MaximizeProvider>,
    { wrapper: keyMapWrapper(options.appKeys) },
  )
}

/** A file row's name starts with its path; its line counts and state follow. */
function fileRow(path: string): RegExp {
  return new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&')}(、|$)`, 'u')
}

/** A mouse resting on a tooltip's trigger: Base UI's Tooltip opens on mouseenter from a mouse, then a resting pointer. */
function hover(trigger: Element) {
  fireEvent.pointerEnter(trigger, { pointerType: 'mouse' })
  fireEvent.mouseEnter(trigger)
  fireEvent.mouseMove(trigger)
}

/** Opens the search of the code and gives its field. */
function openFind() {
  fireEvent.keyDown(document.body, { ctrlKey: true, key: 'f' })
  return screen.getByRole('textbox', { name: '全ファイルの差分を検索' })
}

/** The path in the file heading. */
const shownPath = () => document.querySelector('bdi')?.textContent

function makeDiff(diff: string, oldPath = 'src/example.ts', newPath = oldPath): Diff {
  return { oldPath, newPath, diff, newFile: oldPath === '/dev/null', deletedFile: newPath === '/dev/null', renamedFile: oldPath !== newPath, tooLarge: false, collapsed: false }
}

function renderMany(diffList: Diff[], options: { context?: ReviewedFileContext; initialFile?: string } = {}) {
  function Harness() {
    const [selectedFile, setSelectedFile] = useState(options.initialFile ?? diffList[0]?.newPath ?? null)
    const [view, setView] = useState<'diff' | 'file'>('diff')
    return <DiffViewer diffs={diffList} onComment={vi.fn()} onSelectFile={setSelectedFile} onViewChange={setView} reviewContext={options.context} selectedFile={selectedFile} selectedPosition={undefined} view={view} />
  }
  return render(<Harness />, { wrapper: keyMapWrapper() })
}

// jsdom has no container layout. Exercise each placement separately; browser checks cover the breakpoints.
const placement = document.createElement('style')
function setDocked(docked: boolean) {
  const hidden = docked ? ['treeOverlay', 'outlineOverlay'] : ['treeDock', 'outlineDock', 'navigator', 'outline']
  placement.textContent = hidden.map(key => '.' + viewerStyles[key]).join(', ') + ' { display: none }'
}
beforeEach(() => {
  document.head.append(placement)
  setDocked(false)
  vi.stubGlobal('ResizeObserver', class extends ResizeObserver {
    private notify: ResizeObserverCallback
    constructor(notify: ResizeObserverCallback) { super(notify); this.notify = notify }
    observe(element: Element) {
      if (element.classList.contains(viewerStyles.outline) && getComputedStyle(element).display !== 'none') {
        this.notify([{ target: element, contentRect: new DOMRect(0, 0, 220, 400) } as ResizeObserverEntry], this)
      }
    }
  })
})
afterEach(() => {
  placement.remove()
  vi.unstubAllGlobals()
})

describe('DiffViewer', () => {
  beforeEach(() => localStorage.clear())

  it('identifies the first displayed file before an explicit selection', () => {
    const diff = makeDiff('@@ -1 +1 @@\n-old\n+new\n')
    render(<DiffViewer diffs={[diff]} onComment={vi.fn()} onSelectFile={vi.fn()} selectedFile={null} selectedPosition={undefined} view="diff" onViewChange={vi.fn()} />)
    expect(screen.queryByText('ファイルを選択')).not.toBeInTheDocument()
    expect(shownPath()).toBe('src/example.ts')
    // The file list is shown only in wide containers; it still marks the displayed file.
    expect(screen.getByRole('button', { hidden: true, name: fileRow('src/example.ts') })).toHaveAttribute('aria-current', 'true')
  })

  it('compares old and new side by side, pairs changed lines and comments on the chosen side', () => {
    localStorage.removeItem('gitlab-desktop:device:diff-layout')
    const onComment = vi.fn()
    const diff = makeDiff('@@ -1,4 +1,3 @@\n a\n-b\n-c\n+d\n e\n')
    const view = render(<DiffViewer diffs={[diff]} onComment={onComment} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile={diff.newPath} selectedPosition={undefined} view="diff" />)

    expect(screen.getAllByTestId('diff-line')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))

    const rows = screen.getAllByTestId('diff-split-row')
    expect(rows).toHaveLength(4)
    expect(rows.map((row) => Array.from(row.querySelectorAll('[data-split-code]'), (cell) => cell.textContent))).toEqual([['a', 'a'], ['b', 'd'], ['c', ''], ['e', 'e']])
    expect(screen.queryByTestId('diff-line')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'src/example.tsの変更前の2行目にコメント' }))
    expect(onComment).toHaveBeenLastCalledWith(expect.objectContaining({ newLine: undefined, oldLine: 2 }))
    fireEvent.click(screen.getByRole('button', { name: 'src/example.tsの2行目にコメント' }))
    expect(onComment).toHaveBeenLastCalledWith(expect.objectContaining({ newLine: 2, oldLine: undefined }))
    // A context row offers one action carrying both line numbers.
    fireEvent.click(screen.getByRole('button', { name: 'src/example.tsの3行目にコメント' }))
    expect(onComment).toHaveBeenLastCalledWith(expect.objectContaining({ newLine: 3, oldLine: 4 }))

    // The choice is remembered for the next file or session.
    view.unmount()
    render(<DiffViewer diffs={[diff]} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile={diff.newPath} selectedPosition={undefined} view="diff" />)
    expect(screen.getAllByTestId('diff-split-row')).toHaveLength(4)
    localStorage.removeItem('gitlab-desktop:device:diff-layout')
  })

  describe('the options menu of the file header', () => {
    const more = () => screen.queryByRole('button', { name: /その他の操作/ })
    const renderAt = (width: number) => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
      return renderMany([makeDiff('@@ -1 +1 @@\n-a\n+b\n', 'src/a.ts'), makeDiff('@@ -1 +1 @@\n-c\n+d\n', 'src/b.ts')])
    }
    afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

    it('is not there while every control fits', () => {
      renderAt(1200)
      expect(more()).not.toBeInTheDocument()
    })

    it('holds only the controls that do not fit', async () => {
      renderAt(1050)
      fireEvent.click(more()!)
      const menu = await screen.findByRole('menu')
      expect([...menu.querySelectorAll('[role^="menuitem"]')].map((item) => item.textContent)).toEqual(['空白を無視'])
    })

    it('shows settings as checks and choices as radios, and stays open while they change', async () => {
      renderAt(500)
      fireEvent.click(more()!)
      expect(await screen.findByRole('menuitem', { name: '前のファイル' })).toHaveAttribute('aria-disabled', 'true')
      expect(screen.getByRole('menuitemradio', { name: '統合表示' })).toBeChecked()
      fireEvent.click(screen.getByRole('menuitemradio', { name: '左右に並べて比較' }))
      expect(screen.getByRole('menuitemradio', { name: '左右に並べて比較' })).toBeChecked()
      expect(screen.getByRole('menuitemcheckbox', { name: '長い行を折り返す' })).toBeChecked()
      fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '長い行を折り返す' }))
      expect(screen.getByRole('menuitemcheckbox', { name: '長い行を折り返す' })).not.toBeChecked()
    })
  })

  it('moves between changed files from the file header', () => {
    const onSelectFile = vi.fn()
    const first = makeDiff('@@ -1 +1 @@\n-a\n+b\n', 'src/a.ts')
    const second = makeDiff('@@ -1 +1 @@\n-c\n+d\n', 'src/b.ts')
    render(<DiffViewer diffs={[first, second]} onComment={vi.fn()} onSelectFile={onSelectFile} onViewChange={vi.fn()} selectedFile="src/a.ts" selectedPosition={undefined} view="diff" />)
    expect(screen.getByRole('button', { name: '前のファイル' })).toBeDisabled()
    expect(screen.getByText('1/2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '次のファイル' }))
    expect(onSelectFile).toHaveBeenCalledWith('src/b.ts')
  })

  it('starts each newly selected file in a fresh scroll area while keeping the search text', () => {
    const view = renderMany([makeDiff('@@ -1 +1 @@\n-a\n+b\n', 'src/a.ts'), makeDiff('@@ -1 +1 @@\n-c\n+d\n', 'src/b.ts')])
    fireEvent.change(openFind(), { target: { value: 'zzz' } })
    const firstRows = view.container.querySelector('[data-diff-rows]')

    fireEvent.click(screen.getByRole('button', { name: '次のファイル' }))

    expect(view.container.querySelector('[data-diff-rows]')).not.toBe(firstRows)
    expect(screen.getByRole('textbox', { name: '全ファイルの差分を検索' })).toHaveValue('zzz')
  })

  it('marks unchanged lines omitted between hunks', () => {
    const diff = makeDiff('@@ -3,2 +3,2 @@\n a\n-b\n+c\n@@ -20,1 +20,2 @@\n d\n+e\n')
    renderViewer(diff)
    expect(screen.getByText('⋯ 変更のない2行')).toBeInTheDocument()
    expect(screen.getByText('⋯ 変更のない15行')).toBeInTheDocument()
    expect(screen.getAllByTestId('diff-line')).toHaveLength(5)
    // Once for the file on screen and once for the totals, as this is the only file.
    expect(screen.getAllByLabelText('追加2行、削除1行')).toHaveLength(2)
  })

  it('folds an indented block like an editor, in both layouts, and opens it again', () => {
    localStorage.removeItem('gitlab-desktop:device:diff-layout')
    const diff = makeDiff('@@ -1,5 +1,6 @@\n function a() {\n   one()\n-  two()\n+  three()\n+  four()\n }\n b()\n')
    renderViewer(diff)
    expect(screen.getAllByTestId('diff-line')).toHaveLength(7)
    fireEvent.click(screen.getByRole('button', { name: '4行を折りたたむ' }))
    // The closing brace stays, as in an editor.
    expect(screen.getAllByTestId('diff-line').map((row) => row.textContent)).toEqual([expect.stringContaining('function a() {⋯ 4行'), expect.stringContaining('}'), expect.stringContaining('b()')])
    fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))
    expect(screen.getAllByTestId('diff-split-row')).toHaveLength(3)
    fireEvent.click(screen.getByText('⋯ 4行'))
    expect(screen.getAllByTestId('diff-split-row')).toHaveLength(6)
    expect(screen.getByRole('button', { name: '4行を折りたたむ' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens a fold to show the search result inside it', () => {
    const diff = makeDiff('@@ -1,3 +1,3 @@\n if (x) {\n-  hidden()\n+  found()\n }\n')
    renderViewer(diff)
    fireEvent.click(screen.getByRole('button', { name: '2行を折りたたむ' }))
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
    fireEvent.change(openFind(), { target: { value: 'found' } })
    fireEvent.click(screen.getByRole('button', { name: '次の検索結果' }))
    expect(screen.getAllByTestId('diff-line')).toHaveLength(4)
  })

  it('folds blocks of the whole file too', () => {
    renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n'), { fileContent: 'class A {\n  a() {\n    x()\n  }\n}\n', view: 'file' })
    fireEvent.click(screen.getByRole('button', { name: '3行を折りたたむ' }))
    expect(screen.getAllByTestId('file-line').map((row) => row.textContent)).toEqual(['1class A {⋯ 3行', '5}'])
  })

  it('totals the changed lines of every file and says which files it could not count', () => {
    const omitted = { ...makeDiff('', 'src/huge.ts'), tooLarge: true }
    renderMany([makeDiff('@@ -1 +1,2 @@\n-a\n+b\n+c\n', 'src/one.ts'), makeDiff('@@ -1,2 +1 @@\n-a\n-b\n+c\n', 'src/two.ts'), omitted])
    expect(screen.getByText('3ファイル変更')).toBeInTheDocument()
    expect(screen.getByLabelText('追加3行、削除3行')).toBeInTheDocument()
    expect(screen.getByText('差分のない1ファイルは行数に含みません')).toBeInTheDocument()
    expect(screen.getByRole('button', { hidden: true, name: 'src/two.ts、追加1行、削除2行' })).toBeInTheDocument()
    // A count of nothing would not be true of a file whose diff is not here.
    expect(screen.getByRole('button', { hidden: true, name: 'src/huge.ts' })).toBeInTheDocument()
  })

  it('counts folded whitespace changes as unchanged in the totals too', () => {
    localStorage.setItem('gitlab-desktop:device:diff-ignore-whitespace', 'true')
    renderMany([makeDiff('@@ -1,2 +1,2 @@\n-a\n-b\n+ a\n+c\n', 'src/one.ts'), makeDiff('@@ -1 +1,2 @@\n a\n+b\n', 'src/two.ts')])
    expect(screen.getByLabelText('追加2行、削除1行')).toBeInTheDocument()
  })

  it('keeps a long path on one line and shows all of it on hover', async () => {
    const path = 'src/features/a/very/long/path/with/many/folders/LongFileName.test.tsx'
    const view = renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n', path))
    const shown = view.container.querySelector('bdi') as HTMLElement
    const [folders, name] = Array.from(shown.children)
    expect(name).toHaveTextContent('LongFileName.test.tsx')
    // The folders give way before the file's name.
    expect(getComputedStyle(folders).whiteSpace).toBe('nowrap')
    expect(getComputedStyle(name).whiteSpace).toBe('nowrap')
    expect(Number(getComputedStyle(folders).flexShrink)).toBeGreaterThan(Number(getComputedStyle(name).flexShrink))
    hover(shown.parentElement!)
    expect((await screen.findByRole('tooltip')).textContent).toBe(path)
    fireEvent.mouseLeave(shown.parentElement!)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
    // The list's rows show the whole path on hover too, anywhere on the row, and no browser tooltip beside it.
    const row = screen.getByRole('button', { hidden: true, name: fileRow(path) })
    expect(row).not.toHaveAttribute('title')
    hover(row)
    expect((await screen.findByRole('tooltip')).textContent).toBe(path)
    // A scroll brings another row under the pointer, and the tooltip goes to it rather than following the row away.
    const next = screen.getAllByRole('button', { hidden: true }).find((button) => button !== row && button.hasAttribute('data-path-tooltip-group'))!
    const elementFromPoint = vi.fn(() => next)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: elementFromPoint })
    try {
      fireEvent.pointerMove(row, { clientX: 10, clientY: 20 })
      fireEvent.scroll(row.parentElement!)
      expect(elementFromPoint).toHaveBeenCalledWith(10, 20)
      await waitFor(() => expect(screen.getAllByRole('tooltip').map((tooltip) => tooltip.textContent)).not.toContain(path))
      // The next row is one of the path's folders.
      expect(path.startsWith(screen.getByRole('tooltip').textContent!.replace(/\/$/, ''))).toBe(true)
      // Off the rows, a scroll leaves no tooltip.
      elementFromPoint.mockReturnValue(document.body)
      fireEvent.scroll(row.parentElement!)
      await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
    } finally {
      Reflect.deleteProperty(document, 'elementFromPoint')
    }
  })

  it('uses the shell to maximize, and Esc restores it without leaving the merge request', () => {
    // The app's Esc, under the diff's, returns to the list.
    const left = vi.fn((event: KeyboardEvent) => event.key === 'Escape')
    const view = renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n'), { appKeys: left })
    fireEvent.click(screen.getByRole('button', { name: '差分を最大表示' }))
    const maximized = screen.getByRole('button', { name: '最大表示を解除 (Esc)' })
    expect(maximized).toHaveAttribute('aria-pressed', 'true')
    const viewer = view.container.querySelector('[data-diff-viewer]')
    expect(viewer).toHaveAttribute('data-diff-maximized', 'true')
    expect(viewer).toContainElement(maximized)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(viewer).not.toHaveAttribute('data-diff-maximized')
    expect(left).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '差分を最大表示' })).toHaveAttribute('aria-pressed', 'false')
    // Not maximized, Esc is the app's again.
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(left).toHaveBeenCalledTimes(1)
  })

  it('lets a focused comment editor have Esc before the maximized view', () => {
    renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n'))
    fireEvent.click(screen.getByRole('button', { name: '差分を最大表示' }))
    const composer = document.createElement('div')
    composer.dataset.composer = ''
    document.body.append(composer)
    fireEvent.keyDown(composer, { key: 'Escape' })
    composer.remove()
    expect(screen.getByRole('button', { name: '最大表示を解除 (Esc)' })).toBeInTheDocument()
  })

  describe('with the file tree beside the diff', () => {
    beforeEach(() => setDocked(true))
    const diff = makeDiff('@@ -1 +1 @@\n-old\n+new\n')

    it('keeps a chosen table of contents entry current until the reader moves the page', async () => {
      Element.prototype.scrollIntoView = vi.fn()
      const view = renderViewer(makeDiff('@@ -1,1 +1,2 @@ function first()\n a\n+b\n@@ -20,1 +21,3 @@\n c\n+export class Second {\n+}\n'))
      const contents = screen.getByRole('navigation', { name: '目次' })
      const entry = (name: string) => within(contents).getByRole('button', { name })
      // The first line stays at the top of the view, as when the file is too short to scroll to the chosen line.
      const atTop = view.container.querySelector('[data-diff-row=unified]')!
      const body = view.container.querySelector<HTMLElement>('[data-diff-body]')!
      body.getBoundingClientRect = () => new DOMRect(0, 0, 700, 200)
      atTop.getBoundingClientRect = () => new DOMRect(0, 0, 700, 20)
      try {
        await waitFor(() => expect(entry('1行目: function first()')).toHaveAttribute('aria-current', 'location'))
        fireEvent.click(entry('21行目: class Second'))
        expect(entry('21行目: class Second')).toHaveAttribute('aria-current', 'location')
        fireEvent.scroll(window)
        await new Promise((resolve) => requestAnimationFrame(resolve))
        expect(entry('21行目: class Second')).toHaveAttribute('aria-current', 'location')
        // Wheeling the list moves only the list.
        fireEvent.wheel(contents)
        await new Promise((resolve) => requestAnimationFrame(resolve))
        expect(entry('21行目: class Second')).toHaveAttribute('aria-current', 'location')
        fireEvent.wheel(atTop)
        await waitFor(() => expect(entry('1行目: function first()')).toHaveAttribute('aria-current', 'location'))
      } finally {
        Reflect.deleteProperty(body, 'getBoundingClientRect')
        Reflect.deleteProperty(atTop, 'getBoundingClientRect')
      }
    })

    it('changes the width of the tree by dragging its edge, and remembers it', () => {
      const view = renderViewer(diff)
      const edge = screen.getByRole('separator', { name: 'ファイル一覧の幅' })
      const tree = screen.getByRole('navigation', { name: '変更ファイル' }).parentElement!
      expect(tree.style.getPropertyValue('--column-width')).toBe('240px')
      fireEvent.pointerDown(edge, { button: 0, clientX: 300, pointerId: 1 })
      fireEvent.pointerMove(edge, { clientX: 400, pointerId: 1 })
      expect(tree.style.getPropertyValue('--resize-preview')).toBe('340px')
      fireEvent.pointerUp(edge, { pointerId: 1 })
      expect(localStorage.getItem('gitlab-desktop:device:diff-file-tree-width')).toBe('340')
      view.unmount()
      renderViewer(diff)
      expect(screen.getByRole('navigation', { name: '変更ファイル' }).parentElement!.style.getPropertyValue('--column-width')).toBe('340px')
    })

    it('saves no width for a click on the edge that moves nothing', () => {
      renderViewer(diff)
      const edge = screen.getByRole('separator', { name: 'ファイル一覧の幅' })
      fireEvent.pointerDown(edge, { button: 0, clientX: 300, pointerId: 1 })
      fireEvent.pointerUp(edge, { pointerId: 1 })
      expect(localStorage.getItem('gitlab-desktop:device:diff-file-tree-width')).toBeNull()
    })

    it('changes the width with the keyboard and back to the default with a double click, within its limits', () => {
      renderViewer(diff)
      const edge = screen.getByRole('separator', { name: 'ファイル一覧の幅' })
      const tree = screen.getByRole('navigation', { name: '変更ファイル' }).parentElement!
      fireEvent.keyDown(edge, { key: 'ArrowRight' })
      expect(tree.style.getPropertyValue('--column-width')).toBe('256px')
      fireEvent.keyDown(edge, { key: 'Home' })
      expect(tree.style.getPropertyValue('--column-width')).toBe('160px')
      fireEvent.keyDown(edge, { key: 'ArrowLeft' })
      expect(tree.style.getPropertyValue('--column-width')).toBe('160px')
      fireEvent.keyDown(edge, { key: 'End' })
      expect(tree.style.getPropertyValue('--column-width')).toBe('600px')
      fireEvent.doubleClick(edge)
      expect(tree.style.getPropertyValue('--column-width')).toBe('240px')
    })
  })

  it('opens the tree over the diff where it does not fit beside it, and closes it on choosing a file', () => {
    const onlyFile = makeDiff('@@ -1 +1 @@\n-old\n+new\n', 'src/one.ts')
    renderMany([onlyFile, makeDiff('@@ -1 +1 @@\n-old\n+new\n', 'src/two.ts')])
    expect(screen.queryByRole('navigation', { name: '変更ファイル' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ファイルツリーを表示' }))
    const tree = screen.getByRole('dialog', { name: '変更ファイル' })
    const second = within(tree).getByRole('button', { name: fileRow('src/two.ts') })
    fireEvent.keyDown(second, { key: ']' })
    expect(shownPath()).toBe('src/one.ts')
    fireEvent.click(second)
    expect(shownPath()).toBe('src/two.ts')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens the contents from the file heading and moves to the chosen entry', () => {
    const diff = makeDiff('@@ -1,1 +1,2 @@ function first()\n a\n+b\n@@ -20,1 +21,3 @@\n c\n+export class Second {\n+}\n')
    const view = renderViewer(diff)
    const host = view.container.querySelector<HTMLElement>('[data-diff-body]')!
    const reveal = vi.spyOn(scrollController(host), 'reveal')
    fireEvent.click(screen.getByRole('button', { name: 'このファイルの目次を表示' }))
    const contents = screen.getByRole('dialog', { name: '目次' })
    expect(within(contents).getByRole('button', { name: '1行目: function first()' })).toBeInTheDocument()
    fireEvent.click(within(contents).getByRole('button', { name: '21行目: class Second' }))
    expect(reveal).toHaveBeenCalledWith(diffLineId(diff.newPath, 'new', 21), { align: 'start', focus: false })
    // Closes as the reader goes to the place.
    expect(screen.queryByRole('navigation', { name: '目次' })).not.toBeInTheDocument()
  })

  it('moves to the rendered block holding a chosen Markdown heading', () => {
    const view = renderViewer(makeDiff('@@ -1,2 +1,3 @@\n # Title\n+## Added heading\n same\n@@ -30,1 +31,2 @@\n end\n+## Last heading\n', 'README.md'))
    const host = view.container.querySelector<HTMLElement>('[data-diff-body]')!
    const heading = view.container.querySelector<HTMLElement>('[data-file-anchor="32"]')!
    host.getBoundingClientRect = () => new DOMRect(0, 100, 500, 300)
    heading.getBoundingClientRect = () => new DOMRect(0, 560 - host.scrollTop, 500, 60)
    fireEvent.click(screen.getByRole('button', { name: 'このファイルの目次を表示' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: '目次' })).getByRole('button', { name: '31行目: Last heading' }))
    expect(heading.getBoundingClientRect().top).toBe(host.getBoundingClientRect().top)
  })

  it('offers no contents in the whole-file view', () => {
    renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n'), { fileContent: 'new\n', view: 'file' })
    // It keeps its place in the heading, out of sight and out of the tab order.
    expect(screen.queryByRole('button', { name: 'このファイルの目次を表示' })).not.toBeInTheDocument()
  })

  it('uses the same scroll area for code in both directions when wrapping is off', () => {
    const view = renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n'))
    const body = view.container.querySelector<HTMLElement>('[data-diff-body]')!
    expect(getComputedStyle(body).overflowX).toBe('hidden')
    fireEvent.click(screen.getByRole('button', { hidden: true, name: '長い行を折り返す' }))
    expect(view.container.querySelector('[data-diff-code]')?.closest('[data-scroll-area]')).toBe(body)
    expect(getComputedStyle(body).overflow).toBe('auto')
    expect(getComputedStyle(body).overflowX).not.toBe('hidden')
    expect(getComputedStyle(body.querySelector('[data-diff-gutter]')!).position).toBe('sticky')
  })

  it('keeps long lines on one line when wrapping is off, and remembers the choice', () => {
    const view = renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n'))
    const toggle = screen.getByRole('button', { hidden: true, name: '長い行を折り返す' })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(getComputedStyle(view.container.querySelector('[data-diff-code]') as HTMLElement).whiteSpace).toBe('pre-wrap')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(getComputedStyle(view.container.querySelector('[data-diff-code]') as HTMLElement).whiteSpace).toBe('pre')
    expect(localStorage.getItem('gitlab-desktop:device:diff-wrap-lines')).toBe('false')
    view.unmount()
    renderViewer(makeDiff('@@ -1 +1 @@\n-old\n+new\n'))
    expect(screen.getByRole('button', { hidden: true, name: '長い行を折り返す' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('mounts distant rows when the overview ruler is clicked or dragged', async () => {
    const lines = Array.from({ length: 500 }, (_, index) => ' line ' + (index + 1))
    const diff = makeDiff('@@ -1,500 +1,500 @@\n' + lines.join('\n') + '\n')
    renderViewer(diff)
    const host = screen.getAllByTestId('diff-line')[0].closest<HTMLElement>('[data-scroll-area]')!
    const controller = scrollController(host)
    const thumb = screen.getByTestId('diff-overview-thumb')
    const track = thumb.parentElement!
    track.getBoundingClientRect = () => new DOMRect(0, 0, 10, 100)
    Object.defineProperty(host, 'scrollHeight', { configurable: true, value: 10000 })
    const id = (line: number) => diffLineId(diff.newPath, 'new', line)
    const visible = vi.spyOn(controller, 'visibleRange').mockReturnValue({ first: id(1), last: id(25) })
    try {
      fireEvent.scroll(host)
      await waitFor(() => expect(thumb.style.getPropertyValue('--ruler-height')).toBe('5%'))
      expect(controller.element(id(201))).toBeNull()
      fireEvent.pointerDown(thumb, { button: 0, clientY: 0, pointerId: 1 })
      fireEvent.pointerMove(thumb, { clientY: 40, pointerId: 1 })
      fireEvent.pointerUp(thumb, { pointerId: 1 })
      expect(controller.element(id(201))).toHaveTextContent('line 201')
      expect(controller.element(id(376))).toBeNull()
      fireEvent.pointerDown(track, { button: 0, clientY: 75, pointerId: 1 })
      expect(controller.element(id(376))).toHaveTextContent('line 376')
    } finally {
      visible.mockRestore()
    }
  })

  it('mounts the end of a long diff on demand without paging', () => {
    const diff = makeDiff(`@@ -1,1500 +1,1500 @@\n${Array.from({ length: 1500 }, (_, index) => ` line ${index + 1}`).join('\n')}\n`)

    renderViewer(diff)

    expect(screen.getAllByTestId('diff-line').length).toBeLessThan(1500)
    const host = screen.getAllByTestId('diff-line')[0].closest<HTMLElement>('[data-scroll-area]')!
    act(() => scrollController(host).reveal(diffLineId(diff.newPath, 'new', 1500), { focus: true }))
    expect(document.activeElement).toHaveTextContent('line 1500')
    expect(screen.getAllByTestId('diff-line').at(-1)).toHaveTextContent('line 1500')
    expect(screen.queryByRole('button', { name: /^次の\d+行$/u })).not.toBeInTheDocument()
  })

  it.each(['old', 'new'] as const)('mounts the requested %s side and keeps its ID through a layout change', (side) => {
    const lines = Array.from({ length: 400 }, (_, i) => '-before ' + (i + 1) + '\n+after ' + (i + 1))
    const diff = makeDiff('@@ -1,400 +1,400 @@\n' + lines.join('\n') + '\n')
    renderViewer(diff)
    fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))
    const host = screen.getAllByTestId('diff-split-row')[0].closest<HTMLElement>('[data-scroll-area]')!
    const controller = scrollController(host)
    const id = diffLineId(diff.newPath, side, 350)
    const text = side === 'old' ? 'before 350' : 'after 350'
    expect(host.textContent).not.toContain(text)
    host.getBoundingClientRect = () => new DOMRect(0, 100, 500, 200)
    const measure = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-diff-row') && this.textContent?.includes(text)
        ? new DOMRect(0, 94, 500, 20) : new DOMRect()
    })
    try {
      act(() => controller.reveal(id, { focus: true }))
      expect(document.activeElement).toHaveTextContent(text)
      for (const name of ['統合表示', '左右に並べて比較']) {
        fireEvent.click(screen.getByRole('button', { name }))
        expect(controller.save()).toEqual({ id, edge: 'top', offset: -6 })
      }
    } finally {
      measure.mockRestore()
    }
  })

  it('highlights code syntax and marks search matches across highlighted tokens', () => {
    renderViewer(makeDiff('@@ -1 +1 @@\n-const enabled = false\n+const enabled = true\n'))

    const added = screen.getAllByTestId('diff-line')[1]
    expect(within(added).getByText('const')).toHaveClass(syntaxStyles['hljs-keyword'])
    expect(within(added).getByText('true')).toHaveClass(syntaxStyles['hljs-literal'])

    fireEvent.change(openFind(), { target: { value: 't enabled' } })
    expect(Array.from(added.querySelectorAll('mark')).map((mark) => mark.textContent).join('')).toBe('t enabled')
  })

  it('windows full-file content without inventing a trailing line', () => {
    const content = Array.from({ length: 2_001 }, (_, index) => `内容 ${index + 1}`).join('\r\n')
    const diff = makeDiff('@@ -1 +1 @@\n-old\n+new\n')

    renderViewer(diff, { fileContent: content, view: 'file' })

    expect(screen.getAllByTestId('file-line')).toHaveLength(150)
    const pieces = screen.getByTestId('file-lines').querySelectorAll('[data-piece]')
    expect(pieces).toHaveLength(41)
    expect(pieces[40]).toHaveAttribute('data-piece-lines', '1')
    expect(pieces[40]).toHaveAttribute('data-empty')
  })

  it('shows a selected comment position far down a long diff and preserves its line number', async () => {
    const diff = makeDiff(`@@ -1,1800 +1,1800 @@\n${Array.from({ length: 1_800 }, (_, index) => ` line ${index + 1}`).join('\n')}\n`)
    const onComment = vi.fn()
    const position: Position = { baseSha: 'base', headSha: 'head', newLine: 1201, newPath: diff.newPath, oldPath: diff.oldPath, positionType: 'text', startSha: 'start' }

    render(
      <DiffViewer diffs={[diff]} onComment={onComment} onSelectFile={vi.fn()} selectedFile={diff.newPath} selectedPosition={position} view="diff" onViewChange={vi.fn()} />,
    )

    const comment = await screen.findByRole('button', { name: 'src/example.tsの1201行目にコメント' })
    fireEvent.click(comment)
    expect(onComment).toHaveBeenCalledWith(expect.objectContaining({ newLine: 1201, newPath: 'src/example.ts' }))
  })

  it('focuses the selected diff line far down a long diff', async () => {
    const diff = makeDiff(`@@ -1,1800 +1,1800 @@\n${Array.from({ length: 1_800 }, (_, index) => ` line ${index + 1}`).join('\n')}\n`)
    const position: Position = { baseSha: 'base', headSha: 'head', newLine: 1201, newPath: diff.newPath, oldPath: diff.oldPath, positionType: 'text', startSha: 'start' }

    renderViewer(diff, { selectedPosition: position })

    const comment = await screen.findByRole('button', { name: 'src/example.tsの1201行目にコメント' })
    const selectedLine = comment.closest('[data-testid="diff-line"]')
    await waitFor(() => expect(selectedLine).toHaveFocus())
    expect(selectedLine).toHaveAttribute('data-line-id')
  })

  it('keeps invalid diff positions un-commentable and reports the unsafe state', () => {
    const diff = makeDiff('@@ -1,2 +1,2 @@\n-old\n+new\n')

    renderViewer(diff)

    expect(screen.getByRole('status')).toHaveTextContent('コメント位置を無効化')
    expect(screen.queryByRole('button', { name: /行目にコメント/u })).not.toBeInTheDocument()
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
  })

  it('searches every loaded diff line of a long diff and navigates results in order', () => {
    const lines = Array.from({ length: 610 }, (_, index) => ` line ${index + 1}${index === 600 || index === 608 ? ' needle' : ''}`).join('\n')
    const diff = makeDiff(`@@ -1,610 +1,610 @@\n${lines}\n`)
    renderMany([diff])

    fireEvent.change(openFind(), { target: { value: 'needle' } })
    fireEvent.click(screen.getByRole('button', { name: '次の検索結果' }))

    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getAllByTestId('diff-line').find((line) => line.dataset.searchActive === 'true')).toHaveTextContent('line 601 needle')

    fireEvent.click(screen.getByRole('button', { name: '次の検索結果' }))
    expect(screen.getByText('2/2')).toBeInTheDocument()
    expect(screen.getAllByTestId('diff-line').find((line) => line.dataset.searchActive === 'true')).toHaveTextContent('line 609 needle')
    fireEvent.click(screen.getByRole('button', { name: '次の検索結果' }))
    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getAllByTestId('diff-line').find((line) => line.dataset.searchActive === 'true')).toHaveTextContent('line 601 needle')
  })

  it('searches across fetched files and marks the active split row', () => {
    const first = makeDiff('@@ -1 +1 @@\n-old\n+new\n', 'src/a.ts')
    const second = makeDiff('@@ -1 +1 @@\n-old needle\n+new needle\n', 'src/b.ts')
    renderMany([first, second])

    fireEvent.click(screen.getByRole('button', { name: '左右に並べて比較' }))
    fireEvent.change(openFind(), { target: { value: 'needle' } })
    fireEvent.click(screen.getByRole('button', { name: '次の検索結果' }))

    expect(shownPath()).toBe('src/b.ts')
    const activeRow = screen.getAllByTestId('diff-split-row').find((row) => row.dataset.searchActive === 'true')
    expect(activeRow).toHaveTextContent('old needle')
    expect(activeRow).toHaveTextContent('new needle')
  })

  it('filters filenames and reports an empty result truthfully', () => {
    const first = makeDiff('@@ -1 +1 @@\n-old\n+new\n', 'src/feature/a.ts')
    const second = makeDiff('@@ -1 +1 @@\n-old\n+new\n', 'src/feature/b.ts')
    const third = makeDiff('@@ -1 +1 @@\n-old\n+new\n', 'src/other.ts')
    renderMany([first, second, third])

    const navigation = screen.getByRole('navigation', { hidden: true, name: '変更ファイル' })
    // The summary line says how many files changed; the tree adds a count only for what its filter leaves.
    expect(within(navigation).queryByText('3')).not.toBeInTheDocument()
    const filter = within(navigation).getByRole('textbox', { hidden: true, name: 'ファイル名を検索' })
    fireEvent.change(filter, { target: { value: 'src/feature/' } })
    expect(within(navigation).getByText('2/3')).toBeInTheDocument()
    expect(within(navigation).getByRole('button', { name: fileRow('src/feature/a.ts'), hidden: true })).toBeInTheDocument()
    expect(within(navigation).getByRole('button', { name: fileRow('src/feature/b.ts'), hidden: true })).toBeInTheDocument()
    expect(within(navigation).queryByRole('button', { name: fileRow('src/other.ts'), hidden: true })).not.toBeInTheDocument()

    // A pasted location that holds the path finds the file as well.
    fireEvent.change(filter, { target: { value: 'https://gitlab.example/-/blob/main/SRC/Other.ts:12' } })
    expect(within(navigation).getByRole('button', { name: fileRow('src/other.ts'), hidden: true })).toBeInTheDocument()
    expect(within(navigation).queryByRole('button', { name: fileRow('src/feature/a.ts'), hidden: true })).not.toBeInTheDocument()

    fireEvent.change(filter, { target: { value: 'does-not-exist' } })
    expect(within(navigation).getByText('一致するファイルはありません。')).toBeInTheDocument()
    // The filter is of the list alone: the file on screen stays, with nothing said over its code.
    expect(shownPath()).toBe('src/feature/a.ts')
    expect(within(document.querySelector<HTMLElement>('[data-diff-body]')!).queryByText('一致するファイルはありません。')).not.toBeInTheDocument()
  })

  it('shows changed files as a folder tree that folds, keeping the shown file visible, and as a flat list', () => {
    setDocked(true)
    const change = '@@ -1 +1 @@\n-old\n+new\n'
    const first = makeDiff(change, 'src/feature/a.ts')
    const second = makeDiff(change, 'src/feature/b.ts')
    const third = makeDiff(change, 'docs/readme.md')
    renderMany([first, second, third], { initialFile: 'docs/readme.md' })

    const navigation = screen.getByRole('navigation', { hidden: true, name: '変更ファイル' })
    // A folder holding only one folder is one row; folders come before files.
    const feature = within(navigation).getByRole('button', { name: 'フォルダ src/feature', hidden: true })
    expect(feature).toHaveTextContent('src/feature')
    expect(within(navigation).getByRole('button', { name: 'フォルダ docs', hidden: true })).toBeInTheDocument()
    fireEvent.click(feature)
    expect(feature).toHaveAttribute('aria-expanded', 'false')
    expect(within(navigation).queryByRole('button', { name: fileRow('src/feature/a.ts'), hidden: true })).not.toBeInTheDocument()
    // The folder of the shown file stays open.
    fireEvent.click(within(navigation).getByRole('button', { name: 'フォルダ docs', hidden: true }))
    expect(within(navigation).getByRole('button', { name: fileRow('docs/readme.md'), hidden: true })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '一覧表示', hidden: true }))
    expect(within(navigation).queryByRole('button', { name: /^フォルダ/u, hidden: true })).not.toBeInTheDocument()
    expect(within(navigation).getByRole('button', { name: fileRow('src/feature/a.ts'), hidden: true })).toBeInTheDocument()
    expect(localStorage.getItem('gitlab-desktop:device:diff-file-list')).toBe('list')
  })

  it('lets the reader hide and restore a docked tree and its filter', () => {
      setDocked(true)
      const change = '@@ -1 +1 @@\n-old\n+new\n'
      renderMany([makeDiff(change, 'src/a.ts'), makeDiff(change, 'src/b.ts')])

      const tree = screen.getByRole('navigation', { name: '変更ファイル' })
      expect(within(tree).getByRole('textbox', { name: 'ファイル名を検索' })).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'ファイルツリーを隠す' }))
      expect(screen.queryByRole('navigation', { name: '変更ファイル' })).not.toBeInTheDocument()
      expect(localStorage.getItem('gitlab-desktop:device:diff-file-tree-hidden')).toBe('true')
      fireEvent.click(screen.getByRole('button', { name: 'ファイルツリーを表示' }))
      expect(screen.getByRole('navigation', { name: '変更ファイル' })).toBeInTheDocument()

  })

  it('persists per-file review marks by account and invalidates them when the diff changes', () => {
    const diff = makeDiff('@@ -1 +1 @@\n-old\n+new\n')
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    const otherAccount = { ...context, userId: '8' }

    const first = renderMany([diff], { context })
    fireEvent.click(screen.getByRole('button', { name: '確認済みにする' }))
    expect(screen.getByRole('button', { name: '確認済み' })).toHaveAttribute('aria-pressed', 'true')
    first.unmount()

    const second = renderMany([diff], { context })
    expect(screen.getByRole('button', { name: '確認済み' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('確認済み')).toBeInTheDocument()
    second.unmount()

    const changedDiff = makeDiff('@@ -1 +1 @@\n-old\n+changed\n')
    const changed = renderMany([changedDiff], { context: { ...context, revision: 'head-a' } })
    expect(screen.getByRole('button', { name: '確認済みにする' })).toBeInTheDocument()
    changed.unmount()

    // A push that leaves the file's diff as it was does not ask for it to be read again.
    const changedHead = renderMany([diff], { context: { ...context, revision: 'head-b' } })
    expect(screen.getByRole('button', { name: '確認済み' })).toHaveAttribute('aria-pressed', 'true')
    changedHead.unmount()

    renderMany([diff], { context: otherAccount })
    expect(screen.getByRole('button', { name: '確認済みにする' })).toBeInTheDocument()
  })

  it('keeps a mark saved with the head SHA on that head, and carries it to the next one', () => {
    const diff = makeDiff('@@ -1 +1 @@\n-old\n+new\n')
    const other = makeDiff('@@ -1 +1 @@\n-old\n+other\n', 'src/other.ts')
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    // As 0.42 saved them: the first on this head, the second on the one before.
    const saved = { 'src/example.ts': '29:sc8qwg:97t6ck', 'src/other.ts': '31:pi227t:tdhjwt' }
    localStorage.setItem(scopedKey(context, 'reviewed-files'), JSON.stringify({ '15:42': saved }))

    const before = renderMany([diff, other], { context })
    expect(screen.getByText('確認済み 1/2')).toBeInTheDocument()
    before.unmount()
    renderMany([diff, other], { context: { ...context, revision: 'head-b' } })
    expect(screen.getByText('確認済み 1/2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '確認済み' })).toBeInTheDocument()
  })

  it('asks for a binary file again on a new head, as its diff does not say what changed', () => {
    const diff = makeDiff('Binary files a/logo.bin and b/logo.bin differ\n', 'logo.bin')
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    const first = renderMany([diff], { context })
    fireEvent.click(screen.getByRole('button', { name: '確認済みにする' }))
    first.unmount()
    const same = renderMany([diff], { context })
    expect(screen.getByRole('button', { name: '確認済み' })).toBeInTheDocument()
    same.unmount()
    renderMany([diff], { context: { ...context, revision: 'head-b' } })
    expect(screen.getByRole('button', { name: '確認済みにする' })).toBeInTheDocument()
  })

  it('does not offer review marks for incomplete or invalid diffs', () => {
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    const incomplete = { ...makeDiff('@@ -1 +1 @@\n-old\n+new\n'), tooLarge: true }
    const collapsed = { ...makeDiff('@@ -1 +1 @@\n-old\n+new\n'), collapsed: true }
    const malformed = makeDiff('@@ -1,2 +1,2 @@\n-old\n+new\n')
    const missing = makeDiff('')

    for (const diff of [incomplete, collapsed, malformed, missing]) {
      const rendered = renderMany([diff], { context })
      expect(screen.queryByRole('button', { name: '確認済みにする' })).not.toBeInTheDocument()
      rendered.unmount()
    }
  })

  it('bounds persisted review marks to 500 files per merge request', () => {
    const context: ReviewedFileContext = { instanceUrl: 'https://gitlab.example', userId: '7', projectId: '15', mergeRequestIid: '42', revision: 'head-a' }
    const diffText = '@@ -1 +1 @@\n-old\n+new\n'
    setFilesReviewed(context, Array.from({ length: 505 }, (_, index) => makeDiff(diffText, `src/${index}.ts`)), true)

    const saved = JSON.parse(localStorage.getItem(scopedKey(context, 'reviewed-files')) ?? '{}') as Record<string, Record<string, string>>
    const files = saved['15:42']
    expect(Object.keys(files)).toHaveLength(500)
    expect(files['src/0.ts']).toBeUndefined()
    expect(files['src/504.ts']).toBeDefined()
  })
})

describe('DiffViewer line comments', () => {
  const author = { id: '9', name: 'Colleague', username: 'colleague' }
  const at = (headSha: string, line: { newLine?: number; oldLine?: number }): Position => ({ baseSha: 'base', headSha, newPath: 'src/example.ts', oldPath: 'src/example.ts', positionType: 'text', startSha: 'start', ...line })
  const thread = (id: string, position: Position, body: string, resolved = false) => ({ id, individualNote: false, notes: [{ author, body, createdAt: '2026-01-01T00:00:00.000Z', id: `${id}-note`, position, resolvable: true, resolved, system: false }] })

  it('places current threads under their lines, folds resolved ones and counts outdated ones', () => {
    const diff = makeDiff('@@ -1,2 +1,2 @@\n-old\n+new\n same\n')
    render(<DiffViewer discussionHeadSha="head" discussions={[
      thread('removed', at('head', { oldLine: 1 }), '削除行へのコメント'),
      thread('resolved', at('head', { newLine: 2, oldLine: 2 }), '解決済みの本文', true),
      thread('outdated', at('older', { newLine: 1 }), '古い版へのコメント'),
    ]} diffs={[diff]} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile="src/example.ts" selectedPosition={undefined} view="diff" />)

    const removed = screen.getByText('削除行へのコメント').closest('[data-diff-threads]')
    expect(removed?.previousElementSibling?.textContent).toContain('old')
    expect(screen.queryByText('解決済みの本文')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '表示' }))
    expect(screen.getByText('解決済みの本文').closest('[data-diff-threads]')?.previousElementSibling?.textContent).toContain('same')
    expect(screen.queryByText('古い版へのコメント')).not.toBeInTheDocument()
    expect(screen.getByText(/古い版へのコメント1件/u)).toBeInTheDocument()
  })
})

describe('DiffViewer multi-line comments and whitespace', () => {
  beforeEach(() => localStorage.clear())
  // Rows: a (10/10), -b (11), +B (11), +C (12), d (12/13) | -x (30), +y (31)
  const diff = makeDiff('@@ -10,3 +10,4 @@\n a\n-b\n+B\n+C\n d\n@@ -30 +31 @@\n-x\n+y\n')
  const renderFor = (onComment = vi.fn(), extra: Partial<React.ComponentProps<typeof DiffViewer>> = {}) => {
    render(<DiffViewer diffs={[diff]} onComment={onComment} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile="src/example.ts" selectedPosition={undefined} view="diff" {...extra} />)
    return onComment
  }
  const lineButton = (label: string, index = 0) => screen.getAllByRole('button', { name: `src/example.tsの${label}行目にコメント` })[index]

  it('chooses lines with Shift+↑/↓ on the comment buttons and comments on them with Enter', async () => {
    const onComment = renderFor()
    lineButton('10').focus()
    fireEvent.keyDown(lineButton('10'), { key: 'ArrowDown', shiftKey: true })
    await waitFor(() => expect(lineButton('11', 0)).toHaveFocus())
    fireEvent.keyDown(lineButton('11', 0), { key: 'ArrowDown', shiftKey: true })
    await waitFor(() => expect(lineButton('11', 1)).toHaveFocus())
    expect(screen.getByText(/10〜11行目を選択中です/u)).toBeInTheDocument()
    expect(screen.getAllByTestId('diff-line').filter((row) => row.dataset.range === 'true')).toHaveLength(3)

    // Enter on a button is a click; it comments on the chosen lines.
    fireEvent.click(lineButton('11', 1))
    expect(onComment).toHaveBeenLastCalledWith(expect.objectContaining({
      lineRange: { end: { newLine: 11, newPosition: 11, oldPosition: 12 }, hunk: { newCount: 4, newStart: 10, oldCount: 3, oldStart: 10 }, start: { newLine: 10, newPosition: 10, oldLine: 10, oldPosition: 10 } },
      newLine: 11,
    }))
  })

  it('does not choose lines across hunks, and Esc drops a choice', () => {
    const onComment = renderFor()
    fireEvent.keyDown(lineButton('13'), { key: 'ArrowDown', shiftKey: true })
    expect(screen.queryByText(/行目を選択中です/u)).not.toBeInTheDocument()
    fireEvent.keyDown(lineButton('13'), { key: 'ArrowUp', shiftKey: true })
    expect(screen.getByText(/12〜13行目を選択中です/u)).toBeInTheDocument()
    fireEvent.keyDown(lineButton('12'), { key: 'Escape' })
    expect(screen.queryByText(/行目を選択中です/u)).not.toBeInTheDocument()

    fireEvent.click(lineButton('13'))
    fireEvent.click(lineButton('31'), { shiftKey: true })
    expect(onComment).toHaveBeenLastCalledWith(expect.not.objectContaining({ lineRange: expect.anything() }))
  })

  it('chooses lines by dragging over the gutter or by Shift+click', () => {
    const onComment = renderFor()
    fireEvent.mouseDown(lineButton('10'), { button: 0 })
    const rows = screen.getAllByTestId('diff-line')
    fireEvent.mouseOver(rows[3])
    expect(rows.map((row) => row.dataset.range === 'true')).toEqual([true, true, true, true, false, false, false])
    fireEvent.mouseUp(window)
    expect(onComment).toHaveBeenLastCalledWith(expect.objectContaining({ lineRange: expect.objectContaining({ end: expect.objectContaining({ newLine: 12 }), start: expect.objectContaining({ newLine: 10 }) }), newLine: 12 }))

    fireEvent.click(lineButton('11', 1))
    fireEvent.click(lineButton('13'), { shiftKey: true })
    expect(onComment).toHaveBeenLastCalledWith(expect.objectContaining({ lineRange: expect.objectContaining({ end: expect.objectContaining({ newLine: 13, oldLine: 12 }), start: expect.objectContaining({ newLine: 11 }) }), newLine: 13 }))
  })

  it('shows a multi-line comment under its last line with its lines', () => {
    const author = { id: '9', name: 'Colleague', username: 'colleague' }
    const position: Position = { baseSha: 'base', headSha: 'head', lineRange: { end: { newLine: 12, type: 'new' }, start: { newLine: 10, oldLine: 10, type: 'old' } }, newLine: 12, newPath: 'src/example.ts', oldPath: 'src/example.ts', positionType: 'text', startSha: 'start' }
    renderFor(vi.fn(), { discussionHeadSha: 'head', discussions: [{ id: 'range', individualNote: false, notes: [{ author, body: '3行への指摘', createdAt: '2026-01-01T00:00:00.000Z', id: 'n1', position, resolvable: true, resolved: false, system: false }] }] })
    const thread = screen.getByText('3行への指摘').closest('[data-diff-threads]') as HTMLElement
    expect(thread.previousElementSibling?.textContent).toContain('C')
    expect(within(thread).getByText('10〜12行目へのコメント')).toBeInTheDocument()
  })

  it('folds whitespace-only changes when asked, remembers it, and stops new line comments meanwhile', () => {
    const spaced = makeDiff('@@ -1,3 +1,3 @@\n-if (a) {\n-  run()\n+if (a)  {\n+    run()\n }\n', 'src/space.ts')
    const view = render(<DiffViewer allowComments diffs={[spaced]} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile="src/space.ts" selectedPosition={undefined} view="diff" />)
    expect(screen.getAllByTestId('diff-line')).toHaveLength(5)

    fireEvent.click(screen.getByRole('button', { name: '空白を無視' }))
    const rows = screen.getAllByTestId('diff-line')
    expect(rows.map((row) => row.dataset.kind)).toEqual(['context', 'context', 'context'])
    expect(rows[1].textContent).toContain('    run()')
    expect(screen.getByText('このファイルは空白の変更のみです。')).toBeInTheDocument()
    expect(screen.getByText(/新しい行コメントは書けません/u)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /行目にコメント$/u })).not.toBeInTheDocument()
    expect(localStorage.getItem('gitlab-desktop:device:diff-ignore-whitespace')).toBe('true')

    view.unmount()
    renderFor()
    expect(screen.getByRole('button', { name: '空白を無視' })).toHaveAttribute('aria-pressed', 'true')
    // Real changes stay changes while whitespace is ignored.
    expect(screen.getAllByTestId('diff-line').filter((row) => row.dataset.kind !== 'context')).toHaveLength(5)
  })
})

describe('Markdown full-file preview', () => {
  it('renders Markdown by default and allows inspecting the original source', () => {
    render(
      <FullFileView content={'# Example heading\n\n**important**'} language="markdown" loading={false} path="docs/guide.MD" />
    )
    expect(screen.getByRole('heading', { name: 'Example heading' })).toBeInTheDocument()
    expect(screen.queryByTestId('file-line')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
    expect(screen.getAllByTestId('file-line').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Markdownをレンダリング' }))
    expect(screen.getByRole('heading', { name: 'Example heading' })).toBeInTheDocument()
  })
})

describe('Markdown rendered diff presentation', () => {
  beforeEach(() => localStorage.clear())

  it('renders only edited lines, highlights additions and removals, and switches back to reviewable source diff', () => {
    const diff = makeDiff('@@ -1,4 +1,4 @@\n # Unchanged title\n-## Old review\n+## **New review**\n context outside the change\n ending\n', 'docs/README.md')
    renderViewer(diff, { fileContent: '# Whole README\n\nSomething else', view: 'diff' })
    const preview = screen.getByRole('region', { name: 'Markdown差分プレビュー' })
    expect(within(preview).getByRole('heading', { name: 'Old review' })).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { name: 'New review' })).toBeInTheDocument()
    expect(within(preview).queryByText('Unchanged title')).not.toBeInTheDocument()
    expect(screen.queryByText('Whole README')).not.toBeInTheDocument()
    expect(within(preview).getByRole('region', { name: '削除 2行目' })).toHaveAttribute('data-change', 'remove')
    expect(within(preview).getByRole('region', { name: '追加 2行目' })).toHaveAttribute('data-change', 'add')
    expect(screen.queryByTestId('diff-line')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Markdown差分のソースを表示' }))
    expect(screen.getAllByTestId('diff-line')).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Markdown差分をプレビュー表示' })).toBeInTheDocument()
  })

  it('opens a linked old line comment in the source diff, retaining the line selection', () => {
    const diff = makeDiff('@@ -5,1 +5,1 @@\n-before\n+after\n', 'docs/guide.markdown')
    const selectedPosition: Position = { baseSha: 'base', headSha: 'head', newLine: 5, newPath: 'docs/guide.markdown', oldPath: 'docs/guide.markdown', positionType: 'text', startSha: 'start' }
    renderViewer(diff, { selectedPosition, view: 'diff' })
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
    expect(screen.queryByRole('region', { name: 'Markdown差分プレビュー' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Markdown差分をプレビュー表示' }))
    expect(screen.getByRole('region', { name: 'Markdown差分プレビュー' })).toBeInTheDocument()
  })
})
