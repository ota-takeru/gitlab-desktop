import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { TextLink } from '../../ui/TextLink'
import { hairline } from '../../ui/lines'
import place from '../../ui/place.module.css'
import styles from './LineHistoryView.module.css'
import text from './text.module.css'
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
import { Row } from '../../components/Row'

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
  const listRef = useRef<HTMLDivElement>(null)
  const startFieldRef = useRef<HTMLInputElement>(null)
  const selectedIndex = Math.min(selected, Math.max(0, history.steps.length - 1))
  const step = history.steps[selectedIndex]
  const draftStart = Number(rangeDraft.start)
  const draftEnd = Number(rangeDraft.end)
  const draftValid = Number.isSafeInteger(draftStart) && Number.isSafeInteger(draftEnd) && draftStart >= 1 && draftEnd >= draftStart && draftEnd - draftStart < MAX_HISTORY_LINES
  const fromStart = base.keep === 0 && base.cursor === start

  const moveSelection = (event: React.KeyboardEvent, index: number) => {
    const target = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : -1
    if (target < 0 || target >= history.steps.length) return
    event.preventDefault()
    setSelected(target)
    listRef.current?.querySelector<HTMLElement>(`[data-step="${target}"]`)?.focus()
  }
  /** Lets the range form follow other lines of `cursor`, after the first `keep` steps. */
  const editRangeFrom = (cursor: HistoryCursor, keep: number) => {
    setBase({ cursor, keep })
    setRangeDraft({ start: String(cursor.range.start), end: String(cursor.range.end) })
    startFieldRef.current?.focus()
    startFieldRef.current?.select()
  }

  return <div aria-label={t('review.history.label', { path: start.path })} className={styles.view} role="region">
    <Row className={`${hairline('bottom')} ${styles.header}`} gap={8}>
      <div className={styles.heading}>
        <p className={styles.strong}>{t('review.history.title', { start: String(start.range.start), end: String(start.range.end) })}</p>
        <span className={`${text.caption} ${fromStart ? text.muted : text.primary} ${text.breakAnywhere}`}>
          {fromStart ? t('review.history.base.start', { path: start.path }) : t('review.history.base.commit', { path: base.cursor.path, sha: shortSha(base.cursor.sha) })}
        </span>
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
        <Field className={styles.rangeField}><FieldLabel>{t('review.history.rangeStart')}</FieldLabel><Input inputMode="numeric" onChange={(event) => setRangeDraft((draft) => ({ ...draft, start: event.target.value }))} ref={startFieldRef} value={rangeDraft.start} /></Field>
        <Field className={styles.rangeField}><FieldLabel>{t('review.history.rangeEnd')}</FieldLabel><Input inputMode="numeric" onChange={(event) => setRangeDraft((draft) => ({ ...draft, end: event.target.value }))} value={rangeDraft.end} /></Field>
        <Button disabled={!draftValid} kind="secondary" type="submit">{t('review.history.restart')}</Button>
        {fromStart ? null : <Button onClick={() => editRangeFrom(start, 0)}>{t('review.history.base.reset')}</Button>}
      </Row>
      <Button onClick={onClose} kind="secondary">{closeLabel ?? t('review.history.close')}</Button>
    </Row>
    <div className={styles.body}>
      <div aria-label={t('review.history.steps')} className={`${hairline('right')} ${styles.steps}`} ref={listRef} role="list">
        {history.steps.map((item, index) => {
          const moved = index > 0 && (item.range.start !== history.steps[index - 1].before?.start || item.range.end !== history.steps[index - 1].before?.end)
          const changedRange = index === 0 ? item.range.start !== start.range.start || item.range.end !== start.range.end : moved
          return <div key={`${item.commit.commitId}:${index}`} role="listitem">
            <button
              aria-current={index === selectedIndex ? 'true' : undefined}
              className={stepClass}
              data-step={index}
              onClick={() => setSelected(index)}
              onKeyDown={(event: React.KeyboardEvent) => moveSelection(event, index)}
              type="button"
            >
              <p className={`${styles.strong} ${text.truncate}`}>{item.commit.title || t('review.blame.noMessage')}</p>
              <div className={`${text.caption} ${text.muted} ${text.truncate}`}><span className={text.code}>{shortSha(item.commit.commitId)}</span> · {item.commit.authorName || t('review.blame.unknownAuthor')} · {item.commit.committedAt ? formatAbsoluteTime(item.commit.committedAt) : t('review.blame.unknownTime')}</div>
              {changedRange ? <div className={`${text.caption} ${text.primary}`}>{t('review.history.rangeAt', { start: String(item.range.start), end: String(item.range.end) })}</div> : null}
            </button>
          </div>
        })}
        <div className={styles.stepsEnd}>
          {history.loading ? <span className={`${text.caption} ${text.muted}`} role="status">{t('review.history.loading')}</span> : null}
          {history.error ? <Alert action={<Button kind="neutral" onClick={history.retry}>{t('review.history.retry')}</Button>} tone="warning">{t('review.history.error', { message: history.error })}</Alert> : null}
          {history.stop ? <span className={`${text.caption} ${text.muted}`} role="status">{t(`review.history.stop.${history.stop}`)}</span> : null}
          {history.stop === 'tooWide' && history.pending ? <Button onClick={() => editRangeFrom(history.pending!, history.steps.length)} kind="secondary" className={place.alignStart}>{t('review.history.narrow', { start: String(history.pending.range.start), end: String(history.pending.range.end) })}</Button> : null}
          {history.canLoadMore && history.steps.length ? <Button onClick={() => {
            // The first step asked for is shown as soon as it arrives.
            setSelected(history.steps.length)
            history.loadMore()
          }} kind="secondary" className={place.alignStart}>{t('review.history.older')}</Button> : null}
        </div>
      </div>
      <div className={styles.detail}>
        {step ? <StepDetail onEditRange={() => editRangeFrom({ path: step.path, range: step.range, sha: step.commit.commitId }, selectedIndex)} projectId={projectId} projectUrl={projectUrl} sessionId={sessionId} step={step} /> : null}
      </div>
    </div>
  </div>
}

const stepClass = `${hairline('bottom')} ${styles.step}`

function StepDetail({ onEditRange, projectId, projectUrl, sessionId, step }: { onEditRange: () => void; projectId: string; projectUrl?: string; sessionId: string; step: HistoryStep }) {
  const t = useT()
  const relatedQuery = useMemo<CommitMergeRequestsQuery>(() => ({ kind: 'commitMergeRequests', projectId, sha: step.commit.commitId }), [projectId, step.commit.commitId])
  const related = useGitLabQuery(sessionId, relatedQuery)
  // A commit's URL opens its screen in the app, where links open in place.
  const { open: openInApp } = useMarkdownLinks()
  const [openError, setOpenError] = useState<string | null>(null)
  const open = (url: string) => {
    setOpenError(null)
    void openGitLabUrl(sessionId, url).catch((error: unknown) => setOpenError(error instanceof Error ? error.message : t('review.blame.openError')))
  }
  return <div className={styles.stepDetail}>
    <p className={`${styles.strong} ${text.breakAnywhere}`}>{step.commit.title || t('review.blame.noMessage')}</p>
    <span className={`${text.caption} ${text.muted}`}><span className={text.code}>{shortSha(step.commit.commitId)}</span> · {step.commit.authorName || t('review.blame.unknownAuthor')} · {step.commit.committedAt ? formatAbsoluteTime(step.commit.committedAt) : t('review.blame.unknownTime')}</span>
    <span className={`${text.caption} ${text.muted} ${text.code} ${text.breakAnywhere}`}>{t('review.history.where', { path: step.path, start: String(step.range.start), end: String(step.range.end) })}</span>
    <Row className={styles.actions} gap={8}>
      {projectUrl ? <Button onClick={() => { const url = commitUrl(projectUrl, step.commit.commitId); if (openInApp) openInApp(url); else open(url) }} kind="secondary">{t(openInApp ? 'review.blame.showCommit' : 'review.blame.openCommit')}</Button> : null}
      <Button onClick={onEditRange}>{t('review.history.editRange')}</Button>
    </Row>
    {related.data?.length ? <div className={styles.related}>
      <span className={`${text.caption} ${text.muted}`}>{t('review.blame.relatedMrs')}</span>
      {related.data.map((mr) => <TextLink className={place.alignStart} key={`${mr.projectId}:${mr.iid}`} onClick={() => open(mr.webUrl)}>!{mr.iid} {mr.title}</TextLink>)}
    </div> : null}
    {openError ? <Alert tone="warning">{openError}</Alert> : null}
    {step.segments.length ? null : <p className={`${text.body2} ${text.muted}`}>{t('review.history.noSegments')}</p>}
    {step.segments.map((segment, index) => <StepSegment key={index} lines={segment} step={step} />)}
  </div>
}

/** One hunk part in the diff viewer's code style; the followed lines carry the accent bar. */
function StepSegment({ lines, step }: { lines: ParsedLine[]; step: HistoryStep }) {
  const t = useT()
  return <figure aria-label={t('review.history.change')} className={segmentClass} role="group">
    {lines.map((line, index) => <div className={styles.segmentLine} data-followed={isFollowedLine(line, step) ? 'true' : undefined} data-kind={line.kind} key={`${line.oldLine ?? ''}:${line.newLine ?? ''}:${index}`}>
      <span className={styles.lineNumber}>{line.oldLine ?? ''}</span>
      <span className={styles.lineNumber}>{line.newLine ?? ''}</span>
      <span aria-hidden className={styles.prefix}>{line.prefix}</span>
      <span className={styles.lineText}>{line.text}</span>
    </div>)}
  </figure>
}

const segmentClass = `${hairline(['top', 'right', 'bottom', 'left'])} ${styles.segment}`
