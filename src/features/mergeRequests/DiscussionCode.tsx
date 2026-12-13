import { useContext, useEffect, useMemo, type ReactNode } from 'react'

import { useScreenReadiness } from '../../components/screenReadinessContext'
import { delayedReveal } from '../../ui/pane'
import { highlightLines, languageForPath } from '../../lib/syntaxHighlight'
import type { FileQuery, Position } from '../../types/gitlab'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { renderCode } from './diffShared'
import shared from './diffShared.module.css'
import { splitFileLines, type ParsedLine } from './diffParser'
import { diffExcerpt, excerptTokens, LINES_AFTER, LINES_BEFORE } from './diffExcerpt'
import { useFadeAfterLoading } from './useFadeAfterLoading'
import { useT } from '../../i18n/useT'
import { DiscussionCodeContext } from './discussionCodeContext'
import styles from './DiscussionCode.module.css'
import { Hint, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'

/** The excerpt's figure, with the diff viewer's token colours. */
const figureClass = `${styles.figure} ${shared.syntax}`


/**
 * The code a line comment refers to: its lines in the current diff, or the
 * file as it was at the commented commit when the diff cannot show them.
 */
export function DiscussionCode({ position }: { position: Position }) {
  const state = useContext(DiscussionCodeContext)
  const current = state && position.headSha === state.headSha ? state : null
  const diff = current?.find(position.newPath || position.oldPath)
  const excerpt = useMemo(() => diff && !diff.tooLarge ? diffExcerpt(diff, position) : null, [diff, position])
  const fade = useFadeAfterLoading(!excerpt && Boolean(current?.searching && !current.readingSaved))
  if (!state) return null
  if (excerpt) return <div className={fade}><DiffExcerpt language={languageForPath(position.newPath || position.oldPath)} lines={excerpt.lines} target={excerpt.target} /></div>
  if (current?.searching) return <CodeLoading readingSaved={current.readingSaved} />
  return <FileExcerpt outdated={!current} position={position} projectId={state.projectId} sessionId={state.sessionId} />
}

/** Lines read above a file excerpt only to colour it. */
const LINES_BEFORE_HIGHLIGHT = 200

function DiffExcerpt({ language, lines, target }: { language: string | null; lines: ParsedLine[]; target: number }) {
  const t = useT()
  const tokens = useMemo(() => excerptTokens(lines, language), [language, lines])
  return <figure aria-label={t('review.code.diffLabel')} className={figureClass} role="group">
    {lines.map((line, index) => (
      <div
        className={`${textClass('code')} ${styles.line} ${styles.diffLine}`}
        data-kind={line.kind}
        data-target={index === target ? 'true' : undefined}
        key={`${line.oldLine ?? ''}:${line.newLine ?? ''}:${index}`}
      >
        <span className={styles.number}>{line.oldLine ?? ''}</span>
        <span className={styles.number}>{line.newLine ?? ''}</span>
        <span aria-hidden className={styles.prefix}>{line.prefix}</span>
        <span className={styles.diffCode}>{renderCode(tokens[index], '')}</span>
      </div>
    ))}
  </figure>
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
  return <div className={fade}>
    {outdated ? <Hint as="div" className={styles.outdated}>{t('review.code.outdated', { sha: sha.slice(0, 8) })}</Hint> : null}
    <figure aria-label={t('review.code.label')} className={figureClass} role="group">
      {lines.slice(start - 1, end).map((content, index) => {
        const number = start + index
        return <div
          className={`${textClass('code')} ${styles.line} ${styles.fileLine}`}
          data-target={number === line ? 'true' : undefined}
          key={number}
        >
          <span className={styles.number}>{number}</span>
          <span className={styles.fileCode}>{renderCode(tokens[index] ?? [{ text: content }], '')}</span>
        </div>
      })}
    </figure>
  </div>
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
  return <div className={delayedReveal} style={{ minHeight: (LINES_BEFORE + 1 + LINES_AFTER) * 20 }}><CodeMessage>{t('review.code.loading')}</CodeMessage></div>
}

function CodeMessage({ children }: { children: ReactNode }) {
  return <StatusText as="div" className={styles.message} role="status" size="sm">{children}</StatusText>
}
