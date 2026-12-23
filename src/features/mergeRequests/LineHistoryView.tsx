import shared from './diffShared.module.css'
import { languageForPath } from '../../lib/syntaxHighlight'
import { renderCode } from './diffShared'
import { useDiffTokens } from './useDiffTokens'
import grid from './CodeGrid.module.css'
import { CodeGrid } from './CodeGrid'
import { useRovingList } from '../../app/commands/useRovingList'
import { isComposing } from '../../lib/eventTargets'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Code, ItemTitle, Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { TextLink } from '../../ui/TextLink'
import { Surface } from '../../ui/Surface'
import styles from './LineHistoryView.module.css'
import { Field, FieldLabel } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useT } from '../../i18n/useT'
import { formatAbsoluteTime, shortSha } from '../../lib/format'
import { useMarkdownLinks } from '../../components/markdownLinksContext'
import { commitUrl, normalizeGitLabError, openGitLabUrl, queryGitLab } from '../../lib/gitlab'
import type { BlameQuery, CommitDiffQuery, CommitMergeRequestsQuery, GitLabQuery, GitLabQueryData } from '../../types/gitlab'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import type { ParsedLine } from './diffParser'
import { historyStep, isFollowedLine, MAX_HISTORY_LINES, type HistoryCursor, type HistoryFetchers, type HistoryStep, type HistoryStop } from './lineHistory'
import { Row } from '../../ui/Row'

interface HistoryState {
  steps: HistoryStep[]
  loading: boolean
  stop: HistoryStop | null
  error: string | null
}

/** Steps read one after another without asking, so a few clicks reach far back. */
export const AUTO_STEPS = 5

/** A commit's blame and diff never change, so the stored copy is used when there is one. */
async function readOnce<Q extends GitLabQuery>(sessionId: string, query: Q, usable: (data: GitLabQueryData<Q>) => boolean = () => true): Promise<GitLabQueryData<Q>> {
  const cached = await queryGitLab({ mode: 'cache', query, sessionId }).catch(() => null)
  if (cached && usable(cached.data)) return cached.data
  const fresh = await queryGitLab({ mode: 'network', query, sessionId })
  if (!fresh) throw new Error('empty response')
  return fresh.data
}

function useLineHistory(sessionId: string, projectId: string, iid: string | undefined, start: HistoryCursor) {
  const [state, setState] = useState<HistoryState>({ error: null, loading: true, steps: [], stop: null })
  const run = useRef(0)
  const fetchers = useMemo<HistoryFetchers>(() => ({
    // Blame stored before the app kept parent commits has to be read again.
    blame: (sha, path, startLine, endLine) => readOnce<BlameQuery>(sessionId, { endLine, kind: 'blame', path, projectId, sha, startLine }, (blocks) => blocks.every((block) => block.parentIds !== undefined)),
    commitDiff: (sha, page) => readOnce<CommitDiffQuery>(sessionId, { ...(iid ? { iid } : {}), kind: 'commitDiff', page, projectId, sha }),
  }), [iid, projectId, sessionId])
  /** Reads up to `count` steps from `cursor`, showing each as it arrives; the caller has shown it as loading. */
  const read = useCallback((cursor: HistoryCursor, steps: HistoryStep[], count: number) => {
    const current = ++run.current
    const readStep = (at: HistoryCursor, before: HistoryStep[], left: number) => {
      historyStep(at, fetchers).then((result) => {
        if (current !== run.current) return
        if (!('commit' in result)) {
          setState({ error: null, loading: false, steps: before, stop: result.stop })
          return
        }
        const after = [...before, result]
        const next = left > 1 && !result.stop ? result.next : null
        setState({ error: null, loading: Boolean(next), steps: after, stop: result.stop ?? null })
        if (next) readStep(next, after, left - 1)
      }, (caught: unknown) => {
        if (current !== run.current) return
        setState({ error: normalizeGitLabError(caught).message, loading: false, steps: before, stop: null })
      })
    }
    readStep(cursor, steps, count)
  }, [fetchers])
  const load = (cursor: HistoryCursor, steps: HistoryStep[]) => {
    setState({ error: null, loading: true, steps, stop: null })
    read(cursor, steps, AUTO_STEPS)
  }
  // The view is keyed by its start, so the first steps are read once, on mount.
  const first = useRef(start)
  useEffect(() => {
    read(first.current, [], AUTO_STEPS)
    return () => { run.current += 1 }
  }, [read])
  /** Where the next step is read from: after the last step, or the start. */
  const pending = state.steps.length ? state.steps.at(-1)!.next : start
  return {
    ...state,
    canLoadMore: Boolean(pending) && !state.loading && !state.stop && !state.error,
    /** Follows `cursor` instead, after the first `keep` steps. */
    follow: (cursor: HistoryCursor, keep: number) => load(cursor, state.steps.slice(0, keep)),
    loadMore: () => { if (pending) load(pending, state.steps) },
    pending,
    retry: () => { if (pending) load(pending, state.steps) },
  }
}

/** The lines the range form follows: from a revision, after the steps that led there. */
interface RangeBase { cursor: HistoryCursor; keep: number }

/** Where the followed lines came from, commit by commit, as `git log -L` shows them. */
export function LineHistoryView({ closeLabel, iid, onClose, onRestart, projectId, projectUrl, sessionId, start }: {
  /** The close button's text; it returns to the diff by default. */
  closeLabel?: string
  /** The MR the commits are read for; a repository file has none. */
  iid?: string
  onClose: () => void
  /** Follows other lines of the starting revision instead. */
  onRestart: (cursor: HistoryCursor) => void
  projectId: string
  /** The project's GitLab page, for opening a commit there. */
  projectUrl?: string
  sessionId: string
  start: HistoryCursor
}) {
  const t = useT()
  const history = useLineHistory(sessionId, projectId, iid, start)
  const [selected, setSelected] = useState(0)
  const [base, setBase] = useState<RangeBase>({ cursor: start, keep: 0 })
  const [rangeDraft, setRangeDraft] = useState({ start: String(start.range.start), end: String(start.range.end) })
  const steps = useRef(new Map<number, HTMLButtonElement>())
  const startFieldRef = useRef<HTMLInputElement>(null)
  const selectedIndex = Math.min(selected, Math.max(0, history.steps.length - 1))
  const step = history.steps[selectedIndex]
  const draftStart = Number(rangeDraft.start)
  const draftEnd = Number(rangeDraft.end)
  const draftValid = Number.isSafeInteger(draftStart) && Number.isSafeInteger(draftEnd) && draftStart >= 1 && draftEnd >= draftStart && draftEnd - draftStart < MAX_HISTORY_LINES
  const fromStart = base.keep === 0 && base.cursor === start

  const adjacentStep = useRovingList(history.steps, selectedIndex)
  const moveSelection = (event: React.KeyboardEvent) => {
    if (isComposing(event) || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
    const target = adjacentStep(event.key)
    if (target < 0 || target >= history.steps.length) return
    event.preventDefault()
    setSelected(target)
    steps.current.get(target)?.focus()
  }
  /** Lets the range form follow other lines of `cursor`, after the first `keep` steps. */
  const editRangeFrom = (cursor: HistoryCursor, keep: number) => {
    setBase({ cursor, keep })
    setRangeDraft({ start: String(cursor.range.start), end: String(cursor.range.end) })
    startFieldRef.current?.focus()
    startFieldRef.current?.select()
  }

  return <div aria-label={t('review.history.label', { path: start.path })} className={styles.view} role="region">
    <Surface renderAs={Row} divider="bottom" className={styles.header} gap={8}>
      <div className={styles.heading}>
        <ItemTitle size="sm">{t('review.history.title', { start: String(start.range.start), end: String(start.range.end) })}</ItemTitle>
        <Meta tone={fromStart ? 'muted' : 'primary'} wrap="anywhere">
          {fromStart ? t('review.history.base.start', { path: start.path }) : t('review.history.base.commit', { path: base.cursor.path, sha: shortSha(base.cursor.sha) })}
        </Meta>
      </div>
      <Row as="form" gap={8} onSubmit={(event) => {
        event.preventDefault()
        if (!draftValid) return
        const cursor = { ...base.cursor, range: { start: draftStart, end: draftEnd } }
        if (fromStart) {
          onRestart(cursor)
          return
        }
        setSelected(base.keep)
        history.follow(cursor, base.keep)
      }}>
        <Field className={styles.rangeField}><FieldLabel>{t('review.history.rangeStart')}</FieldLabel><Input inputMode="numeric" onValueChange={(value) => setRangeDraft((draft) => ({ ...draft, start: value }))} ref={startFieldRef} value={rangeDraft.start} /></Field>
        <Field className={styles.rangeField}><FieldLabel>{t('review.history.rangeEnd')}</FieldLabel><Input inputMode="numeric" onValueChange={(value) => setRangeDraft((draft) => ({ ...draft, end: value }))} value={rangeDraft.end} /></Field>
        <Button disabled={!draftValid} variant="outline" type="submit">{t('review.history.restart')}</Button>
        {fromStart ? null : <Button onClick={() => editRangeFrom(start, 0)}>{t('review.history.base.reset')}</Button>}
      </Row>
      <Button onClick={onClose} variant="outline">{closeLabel ?? t('review.history.close')}</Button>
    </Surface>
    <div className={styles.body}>
      <Surface divider="right" aria-label={t('review.history.steps')} className={styles.steps} role="list">
        {history.steps.map((item, index) => {
          const moved = index > 0 && (item.range.start !== history.steps[index - 1].before?.start || item.range.end !== history.steps[index - 1].before?.end)
          const changedRange = index === 0 ? item.range.start !== start.range.start || item.range.end !== start.range.end : moved
          return <div key={`${item.commit.commitId}:${index}`} role="listitem">
            <Surface renderAs="button" divider="bottom"
              aria-current={index === selectedIndex ? 'true' : undefined}
              className={styles.step}
              data-step={index}
              ref={(element: HTMLButtonElement | null) => { if (element) steps.current.set(index, element); else steps.current.delete(index) }}
              onClick={() => setSelected(index)}
              onKeyDown={(event: React.KeyboardEvent) => moveSelection(event)}
              type="button"
            >
              <ItemTitle size="sm" truncate>{item.commit.title || t('review.blame.noMessage')}</ItemTitle>
              <Meta as="div" truncate><Code>{shortSha(item.commit.commitId)}</Code> · {item.commit.authorName || t('review.blame.unknownAuthor')} · {item.commit.committedAt ? formatAbsoluteTime(item.commit.committedAt, t.locale) : t('review.blame.unknownTime')}</Meta>
              {changedRange ? <Meta as="div" tone="primary">{t('review.history.rangeAt', { start: String(item.range.start), end: String(item.range.end) })}</Meta> : null}
            </Surface>
          </div>
        })}
        <div className={styles.stepsEnd}>
          {history.loading ? <StatusText as="span" role="status" size="sm">{t('review.history.loading')}</StatusText> : null}
          {history.error ? <Alert action={<Button tone="neutral" onClick={history.retry}>{t('review.history.retry')}</Button>} tone="warning">{t('review.history.error', { message: history.error })}</Alert> : null}
          {history.stop ? <StatusText as="span" role="status" size="sm">{t(`review.history.stop.${history.stop}`)}</StatusText> : null}
          {history.stop === 'tooWide' && history.pending ? <Button onClick={() => editRangeFrom(history.pending!, history.steps.length)} variant="outline" className={styles.alignStart}>{t('review.history.narrow', { start: String(history.pending.range.start), end: String(history.pending.range.end) })}</Button> : null}
          {history.canLoadMore && history.steps.length ? <Button onClick={() => {
            // The first step asked for is shown as soon as it arrives.
            setSelected(history.steps.length)
            history.loadMore()
          }} variant="outline" className={styles.alignStart}>{t('review.history.older')}</Button> : null}
        </div>
      </Surface>
      <div className={styles.detail}>
        {step ? <StepDetail onEditRange={() => editRangeFrom({ path: step.path, range: step.range, sha: step.commit.commitId }, selectedIndex)} projectId={projectId} projectUrl={projectUrl} sessionId={sessionId} step={step} /> : null}
      </div>
    </div>
  </div>
}


function StepDetail({ onEditRange, projectId, projectUrl, sessionId, step }: { onEditRange: () => void; projectId: string; projectUrl?: string; sessionId: string; step: HistoryStep }) {
  const t = useT()
  const relatedQuery = useMemo<CommitMergeRequestsQuery>(() => ({ kind: 'commitMergeRequests', projectId, sha: step.commit.commitId }), [projectId, step.commit.commitId])
  const related = useGitLabQuery(sessionId, relatedQuery)
  // The URLs of a commit and an MR open their screens in the app, where links open in place.
  const { open: openInApp } = useMarkdownLinks()
  const [openError, setOpenError] = useState<string | null>(null)
  const open = (url: string) => {
    if (openInApp) {
      openInApp(url)
      return
    }
    setOpenError(null)
    void openGitLabUrl(sessionId, url).catch((error: unknown) => setOpenError(error instanceof Error ? error.message : t('review.blame.openError')))
  }
  return <div className={styles.stepDetail}>
    <ItemTitle size="sm" wrap="anywhere">{step.commit.title || t('review.blame.noMessage')}</ItemTitle>
    <Meta><Code>{shortSha(step.commit.commitId)}</Code> · {step.commit.authorName || t('review.blame.unknownAuthor')} · {step.commit.committedAt ? formatAbsoluteTime(step.commit.committedAt, t.locale) : t('review.blame.unknownTime')}</Meta>
    <Meta mono wrap="anywhere">{t('review.history.where', { path: step.path, start: String(step.range.start), end: String(step.range.end) })}</Meta>
    <Row className={styles.actions} gap={8}>
      {projectUrl ? <Button onClick={() => open(commitUrl(projectUrl, step.commit.commitId))} variant="outline">{t(openInApp ? 'review.blame.showCommit' : 'review.blame.openCommit')}</Button> : null}
      <Button onClick={onEditRange}>{t('review.history.editRange')}</Button>
    </Row>
    {related.data?.length ? <div className={styles.related}>
      <Meta>{t('review.blame.relatedMrs')}</Meta>
      {related.data.map((mr) => <TextLink className={styles.alignStart} key={`${mr.projectId}:${mr.iid}`} onClick={() => open(mr.webUrl)}>!{mr.iid} {mr.title}</TextLink>)}
    </div> : null}
    {openError ? <Alert tone="warning">{openError}</Alert> : null}
    {step.segments.length ? null : <StatusText>{t('review.history.noSegments')}</StatusText>}
    {step.segments.map((segment, index) => <StepSegment key={index} lines={segment} step={step} />)}
  </div>
}

/** One hunk part in the diff viewer's code style; the followed lines carry the accent bar. */
function StepSegment({ lines, step }: { lines: ParsedLine[]; step: HistoryStep }) {
  const t = useT()
  const tokens = useDiffTokens(lines, languageForPath(step.path), true)
  return <Surface renderAs="figure" divider={['top', 'right', 'bottom', 'left']} aria-label={t('review.history.change')} className={styles.segment} role="group">
    {lines.map((line, index) => <CodeGrid layout="excerpt" className={segmentLineClass} data-followed={isFollowedLine(line, step) ? 'true' : undefined} data-kind={line.kind} key={`${line.oldLine ?? ''}:${line.newLine ?? ''}:${index}`}>
      <span className={grid.number}>{line.oldLine ?? ''}</span>
      <span className={grid.number}>{line.newLine ?? ''}</span>
      <span aria-hidden className={grid.prefix}>{line.prefix}</span>
      <span className={grid.excerptCode + ' ' + shared.syntax}>{renderCode(tokens[index], '')}</span>
    </CodeGrid>)}
  </Surface>
}

const segmentLineClass = textClass('code', { tone: 'ink' })
