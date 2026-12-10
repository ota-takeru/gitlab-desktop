import Box from '@mui/material/Box'
import { type Theme } from '@mui/material/styles'
import { memo, useMemo } from 'react'

import { hairline } from '../../components/hairline'
import type { ParsedLine } from './diffParser'
import { rulerMarks } from './diffOverviewMarks'

/** The thinnest mark, so a single line in a long file is still seen. */
const MIN_MARK_PX = 2

/**
 * Where the shown file's changes, line comments and search matches are, as in an editor's overview ruler: the whole
 * file is drawn in the ruler's height, and a click goes to the line at that height. Keyboard users reach the same
 * places through the outline, the search and the thread stepper, so the ruler stays out of the tab order.
 */
export const DiffOverviewRuler = memo(function DiffOverviewRuler({ activeSearchMatch, lines, onJump, searchMatches, threadLines }: { activeSearchMatch: number; lines: ParsedLine[]; onJump: (lineIndex: number) => void; searchMatches: ReadonlySet<number>; threadLines: ReadonlySet<number> }) {
  const marks = useMemo(() => rulerMarks(lines, threadLines, searchMatches, activeSearchMatch), [activeSearchMatch, lines, searchMatches, threadLines])
  const total = lines.length
  if (!total) return null
  const jump = (event: React.MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.height) return
    const ratio = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    onJump(Math.min(total - 1, Math.floor(ratio * total)))
  }
  return <Box aria-hidden data-testid="diff-overview-ruler" sx={{ alignSelf: 'stretch', flex: '0 0 12px' }}>
    <Box onClick={jump} sx={(theme) => ({
      bgcolor: 'surface.list', borderRadius: 1, ...hairline(['top', 'right', 'bottom', 'left'], { position: false }), cursor: 'pointer', height: 'min(100%, calc(100vh - var(--detail-header-height, 0px) - 16px))',
      position: 'sticky', top: 'var(--detail-header-height, 0px)',
      '& [data-mark]': { left: 2, minHeight: MIN_MARK_PX, pointerEvents: 'none', position: 'absolute', right: 2 },
      ...markStyles(theme),
    })}>
      <Box sx={{ inset: '2px 0', position: 'absolute' }}>
        {marks.map((mark) => <span data-mark={mark.kind} key={`${mark.kind}:${mark.start}`} style={{ height: `${(mark.count / total) * 100}%`, top: `${(mark.start / total) * 100}%` }} />)}
      </Box>
    </Box>
  </Box>
})

function markStyles(theme: Theme) {
  return {
    '& [data-mark="add"]': { bgcolor: theme.palette.success.main, opacity: 0.7 },
    '& [data-mark="remove"]': { bgcolor: theme.palette.error.main, opacity: 0.7 },
    // Comments and matches take the right half, so they read beside the change marks under them.
    '& [data-mark="thread"]': { bgcolor: theme.palette.primary.main, left: '50%' },
    '& [data-mark="search"]': { bgcolor: theme.palette.secondary.main, left: '50%', opacity: 0.6 },
    '& [data-mark="active"]': { bgcolor: theme.palette.secondary.main, left: 0 },
  }
}
