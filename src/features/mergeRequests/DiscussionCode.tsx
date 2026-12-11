import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { useEffect, useMemo, type ReactNode } from 'react'

import { delayedRevealSx } from '../../components/paneSx'
import { useScreenReadiness } from '../../components/screenReadinessContext'
import { highlightLines, languageForPath } from '../../lib/syntaxHighlight'
import type { Diff, FileQuery, Position } from '../../types/gitlab'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { renderCode, syntaxStyles } from './diffShared'
import { splitFileLines, type ParsedLine } from './diffParser'
import { diffExcerpt, excerptTokens, LINES_AFTER, LINES_BEFORE } from './diffExcerpt'
import { useFadeAfterLoading } from './useFadeAfterLoading'
import { useT } from '../../i18n/useT'

export interface CurrentDiffs {
  find: (path: string) => Diff | undefined
  /** True until every commented file is found or no further page can help. */
  searching: boolean
  /** Searching a page that comes from the saved data, not yet from the network. */
  readingSaved: boolean
}

/**
 * The code a line comment refers to: its lines in the current diff, or the
 * file as it was at the commented commit when the diff cannot show them.
 */
export function DiscussionCode({ current, position, projectId, sessionId }: { current: CurrentDiffs | null; position: Position; projectId: string; sessionId: string }) {
  const diff = current?.find(position.newPath || position.oldPath)
  const excerpt = useMemo(() => diff && !diff.tooLarge ? diffExcerpt(diff, position) : null, [diff, position])
  const fade = useFadeAfterLoading(!excerpt && Boolean(current?.searching && !current.readingSaved))
  if (excerpt) return <Box className={fade}><DiffExcerpt language={languageForPath(position.newPath || position.oldPath)} lines={excerpt.lines} target={excerpt.target} /></Box>
  if (current?.searching) return <CodeLoading readingSaved={current.readingSaved} />
  return <FileExcerpt outdated={!current} position={position} projectId={projectId} sessionId={sessionId} />
}

/** The diff viewer's code: its type, 20px rows and 44px line-number columns. */
const codeSx = {
  color: 'diff.text',
  fontFamily: 'code.fontFamily',
  fontSize: 'code.fontSize',
  lineHeight: '20px',
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-wrap',
} as const
/** Lines read above a file excerpt only to colour it. */
const LINES_BEFORE_HIGHLIGHT = 200
const numberSx = { color: 'text.secondary', px: 0.5, textAlign: 'right', userSelect: 'none' } as const

function DiffExcerpt({ language, lines, target }: { language: string | null; lines: ParsedLine[]; target: number }) {
  const t = useT()
  const tokens = useMemo(() => excerptTokens(lines, language), [language, lines])
  return <Box aria-label={t('review.code.diffLabel')} component="figure" role="group" sx={(theme) => ({ m: 0, ...syntaxStyles(theme) })}>
    {lines.map((line, index) => (
      <Box
        data-kind={line.kind}
        data-target={index === target ? 'true' : undefined}
        key={`${line.oldLine ?? ''}:${line.newLine ?? ''}:${index}`}
        sx={(theme) => ({
          ...codeSx,
          display: 'grid',
          gridTemplateColumns: '44px 44px 16px minmax(0, 1fr)',
          // Only the background and the +/− mark take the diff colour, as in the diff viewer.
          '&[data-kind="add"]': { bgcolor: theme.palette.diff?.addedBackground, '& .excerpt-prefix': { color: theme.palette.diff?.addedText } },
          '&[data-kind="remove"]': { bgcolor: theme.palette.diff?.deletedBackground, '& .excerpt-prefix': { color: theme.palette.diff?.deletedText } },
          '&[data-target="true"]': { boxShadow: `inset 3px 0 0 ${theme.palette.primary.main}` },
        })}
      >
        <Box component="span" sx={numberSx}>{line.oldLine ?? ''}</Box>
        <Box component="span" sx={numberSx}>{line.newLine ?? ''}</Box>
        <Box aria-hidden className="excerpt-prefix" component="span">{line.prefix}</Box>
        <Box component="span" sx={{ pr: 1 }}>{renderCode(tokens[index], '')}</Box>
      </Box>
    ))}
  </Box>
}

function FileExcerpt({ outdated, position, projectId, sessionId }: { outdated: boolean; position: Position; projectId: string; sessionId: string }) {
  const t = useT()
  // Removed lines exist only in the base version; other lines in the commented head.
  const onNewSide = position.newLine !== undefined
  const line = (onNewSide ? position.newLine : position.oldLine) ?? 0
  const sha = onNewSide ? position.headSha : position.baseSha
  const path = onNewSide ? position.newPath : position.oldPath
  const query = useMemo<FileQuery | null>(() => sha && path ? { kind: 'file', path, projectId, sha } : null, [path, projectId, sha])
  const result = useGitLabQuery<FileQuery>(sessionId, query)
  const lines = useMemo(() => result.data ? splitFileLines(result.data.content) : null, [result.data])
  const start = Math.max(1, line - LINES_BEFORE)
  const end = lines ? Math.min(lines.length, line + LINES_AFTER) : 0
  // The lines before the excerpt are read too, so a comment or string opened above it keeps its colour.
  const tokens = useMemo(() => {
    if (!lines || end < start) return []
    const from = Math.max(1, start - LINES_BEFORE_HIGHLIGHT)
    return highlightLines(lines.slice(from - 1, end), languageForPath(path)).slice(start - from)
  }, [end, lines, path, start])
  const fade = useFadeAfterLoading(Boolean(query) && !lines && !result.error && !result.checkingSavedData)
  if (!query) return null
  if (result.error && !lines) return <CodeMessage>{t('review.code.error', { message: result.error.message })}</CodeMessage>
  if (!lines) return <CodeLoading />
  if (line < 1 || line > lines.length) return <CodeMessage>{t('review.code.lineMissing')}</CodeMessage>
  return <Box className={fade}>
    {outdated ? <Typography color="textSecondary" component="div" sx={{ px: 1, py: 0.5 }} variant="caption">{t('review.code.outdated', { sha: sha.slice(0, 8) })}</Typography> : null}
    <Box aria-label={t('review.code.label')} component="figure" role="group" sx={(theme) => ({ m: 0, ...syntaxStyles(theme) })}>
      {lines.slice(start - 1, end).map((text, index) => {
        const number = start + index
        return <Box
          data-target={number === line ? 'true' : undefined}
          key={number}
          sx={(theme) => ({ ...codeSx, display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr)', '&[data-target="true"]': { bgcolor: 'action.selected', boxShadow: `inset 3px 0 0 ${theme.palette.primary.main}` } })}
        >
          <Box component="span" sx={numberSx}>{number}</Box>
          <Box component="span" sx={{ pl: 1, pr: 1 }}>{renderCode(tokens[index] ?? [{ text }], '')}</Box>
        </Box>
      })}
    </Box>
  </Box>
}

/**
 * Holds a full excerpt's height, so the code arriving does not push away the place the discussion opened at.
 * A screen waiting to show waits for saved code here, inside the tab it belongs to; the words show only for a longer wait.
 */
function CodeLoading({ readingSaved = false }: { readingSaved?: boolean }) {
  const t = useT()
  const holdScreen = useScreenReadiness()
  useEffect(() => {
    if (readingSaved && holdScreen) return holdScreen()
  }, [holdScreen, readingSaved])
  return <Box sx={{ ...delayedRevealSx, minHeight: (LINES_BEFORE + 1 + LINES_AFTER) * 20 }}><CodeMessage>{t('review.code.loading')}</CodeMessage></Box>
}

function CodeMessage({ children }: { children: ReactNode }) {
  return <Typography color="textSecondary" component="div" role="status" sx={{ px: 1.5, py: 1 }} variant="caption">{children}</Typography>
}
