import { render } from '@testing-library/react'
import { ThemeProvider } from '@mui/material/styles'
import { describe, expect, it, vi } from 'vitest'

import { createAppTheme } from '../../theme'
import type { Diff } from '../../types/gitlab'
import { DiffViewer } from './DiffViewer'

// Each diff row renders its LineThreads, so these renders count the rows rendered.
const rows = vi.hoisted(() => ({ rendered: 0 }))
vi.mock('./DiffThreads', async (original) => {
  const actual = await original<typeof import('./DiffThreads')>()
  return { ...actual, LineThreads: (props: Parameters<typeof actual.LineThreads>[0]) => { rows.rendered += 1; return actual.LineThreads(props) } }
})

describe('diff rows rendering again', () => {
  it('do not render again for new thread handlers alone', () => {
    const body = Array.from({ length: 120 }, (_, index) => ` const value${index} = ${index}`).join('\n')
    const diffs: Diff[] = [{ collapsed: false, deletedFile: false, diff: `@@ -1,120 +1,121 @@\n+const added = 0\n${body}\n`, newFile: false, newPath: 'src/a.ts', oldPath: 'src/a.ts', renamedFile: false, tooLarge: false }]
    // The MR screen passes new handlers with every render, as it does when a kept Changes tab shows again.
    const theme = createAppTheme('light')
    const discussions: never[] = []
    const onComment = vi.fn()
    const onSelectFile = vi.fn()
    const onViewChange = vi.fn()
    const view = () => <ThemeProvider theme={theme}><DiffViewer diffs={diffs} discussions={discussions} onComment={onComment} onOpenDiscussion={() => undefined} onSelectFile={onSelectFile} onViewChange={onViewChange} selectedFile="src/a.ts" selectedPosition={undefined} threadActions={{ disabled: false, onReply: vi.fn(), onResolve: vi.fn(), replyComposer: null, replyDiscussionId: null }} view="diff" /></ThemeProvider>
    const { rerender } = render(view())
    expect(rows.rendered).toBeGreaterThan(100)

    rows.rendered = 0
    rerender(view())
    expect(rows.rendered).toBe(0)
  })
})
