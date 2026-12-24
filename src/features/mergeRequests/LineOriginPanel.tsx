import { useId, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'

import { useCommands } from '../../app/commands/useCommands'
import { createPreference, usePreference } from '../../app/preferences/store'
import { useMarkdownLinks } from '../../components/markdownLinksContext'
import { RelativeTime } from '../../components/RelativeTime'
import { useT } from '../../i18n/useT'
import { shortSha } from '../../lib/format'
import { commitUrl, openGitLabUrl } from '../../lib/gitlab'
import { syntaxColors } from '../../components/syntaxColors'
import { languageForPath } from '../../lib/syntaxHighlight'
import { columnWidths } from '../../tokens'
import type { AssociatedMergeRequest, CommitMergeRequestsQuery, RepositoryCommitQuery } from '../../types/gitlab'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { columnStyle } from '../../ui/columnStyle'
import { IconButton } from '../../ui/IconButton'
import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import ExpandLessRoundedIcon from '../../ui/icons/ExpandLessRounded'
import ExpandMoreRoundedIcon from '../../ui/icons/ExpandMoreRounded'
import { Pressable } from '../../ui/Pressable'
import { ResizeHandle } from '../../ui/ResizeHandle'
import { Bar } from '../../ui/Row'
import { Scroll } from '../../ui/Scroll'
import { Divider, Surface } from '../../ui/Surface'
import { Body, GroupLabel, ItemTitle, Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { TextLink } from '../../ui/TextLink'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { CodeGrid } from './CodeGrid'
import grid from './CodeGrid.module.css'
import type { ParsedLine } from './diffParser'
import { renderCode } from './diffShared'
import { lineCount } from './lineGroup'
import { isFollowedLine, type HistoryCursor, type HistoryStep } from './lineHistory'
import { LineOriginContext, ORIGIN_PRESS, readOriginTarget, type OriginMark, type OriginPick, type OriginSides } from './lineOriginTarget'
import styles from './LineOriginPanel.module.css'
import { useDiffTokens } from './useDiffTokens'
import { useLineHistory } from './useLineHistory'
import type { OriginChoice, OriginLinesState, OriginSource } from './useLineOrigin'

const WIDTH = { default: columnWidths.side, max: 800, min: columnWidths.sideNarrow }
const widthPreference = createPreference<number>('line-origin-width', (raw) => {
  const width = Number(raw)
  return width >= WIDTH.min && width <= WIDTH.max ? width : undefined
}, WIDTH.default, { scope: 'device' })

/**
 * The code, with the origin of some of its lines beside it, or below it where both do not fit side by side. It listens
 * for the lines in it (`originTarget`): for their buttons, and for B on the line that has the keyboard.
 */
export function LineOriginLayout({ children, marked, onPick, panel, sides, split }: {
  children: ReactNode
  marked: OriginMark | null
  onPick: (pick: OriginPick) => void
  panel: ReactNode
  /** Null where no line has a history to read. */
  sides: OriginSides | null
  /** The code has two columns, which need more room. */
  split?: boolean
}) {
  const code = useRef<HTMLDivElement>(null)
  const context = useMemo(() => sides && { marked, sides }, [marked, sides])
  useCommands(null, [{ id: 'lineOrigin', when: sides !== null, run: (event) => {
    if (!(event.target instanceof HTMLElement)) return false
    const target = event.target.closest<HTMLElement>('[data-origin]')
    if (!target || !code.current?.contains(target)) return false
    if (!event.repeat) onPick({ ...readOriginTarget(target), byKeyboard: true, opener: event.target })
  } }])
  return <div className={styles.layout}>
    <div className={styles.panes} data-split={split || undefined}>
      <div className={styles.code} onClick={(event) => {
        if (!(event.target instanceof Element)) return
        const pressed = event.target.closest<HTMLElement>(ORIGIN_PRESS)
        const target = event.target.closest<HTMLElement>('[data-origin]')
        // Pressed with the keyboard, a click has no count.
        if (pressed && target) onPick({ ...readOriginTarget(target), byKeyboard: event.detail === 0, opener: pressed instanceof HTMLButtonElement ? pressed : target })
      }} ref={code}><LineOriginContext value={context}>{children}</LineOriginContext></div>
      {panel}
    </div>
  </div>
}

/** Why some lines are as they are: the changes that led to them, newest first. See "Origin of lines" in docs/ui-design.md. */
export function LineOriginPanel({ choice, onClose, onNarrow, panelRef, source, state }: {
  choice: OriginChoice
  onClose: () => void
  onNarrow: (narrowed: boolean) => void
  panelRef: Ref<HTMLDivElement>
  source: OriginSource
  state: OriginLinesState
}) {
  const t = useT()
  const [width, setWidth] = usePreference(widthPreference)
  const { error, lines, retry } = state
  const range = lines?.range ?? { end: choice.line, start: choice.line }
  const place = range.start === range.end ? String(range.start) : t('review.lineRange', { end: String(range.end), start: String(range.start) })
  const title = t(choice.side === 'old' ? 'review.origin.titleOld' : 'review.origin.title', { lines: place })
  const old = choice.side === 'old'
  const sha = old ? source.beforeSha : source.sha
  const start: HistoryCursor | null = lines && sha ? { path: old ? source.oldPath : source.newPath, range: lines.range, sha } : null
  return <section aria-label={title} className={styles.panel} ref={panelRef} style={columnStyle(width)} tabIndex={-1}>
    <Divider className={styles.above} />
    <Divider className={styles.beside} vertical />
    <div className={styles.content}>
      <Surface renderAs={Bar} divider="bottom" className={styles.header} gap={8}>
        <ItemTitle as="h2" className={styles.title} size="sm">{title}</ItemTitle>
        <IconButton label={t('review.origin.close')} onClick={onClose} tooltip><CloseRoundedIcon /></IconButton>
      </Surface>
      <Scroll className={styles.body}>
        {lines?.wide || lines?.added || choice.narrowed || lineCount(range) > 1 ? <div className={styles.scope}>
          {lines?.wide ? <Meta as="p">{t('review.origin.wide')}</Meta> : lines?.added ? <Meta as="p">{t('review.origin.added')}</Meta> : null}
          {choice.narrowed ? <TextLink onClick={() => onNarrow(false)}>{t('review.origin.widen')}</TextLink>
            : lineCount(range) > 1 ? <TextLink onClick={() => onNarrow(true)}>{t('review.origin.narrow', { line: String(choice.line) })}</TextLink> : null}
        </div> : null}
        {error ? <div className={styles.end}><Alert action={<Button tone="neutral" onClick={retry}>{t('review.history.retry')}</Button>} tone="warning">{t('review.history.error', { message: error })}</Alert></div>
          : start ? <OriginSteps key={JSON.stringify(start)} source={source} start={start} />
          : <div className={styles.end}><StatusText role="status" size="sm">{t('review.history.loading')}</StatusText></div>}
      </Scroll>
    </div>
    <ResizeHandle defaultWidth={WIDTH.default} hint={t('review.fileTree.resizeHint')} label={t('review.origin.resize')} max={WIDTH.max} min={WIDTH.min} onWidthChange={setWidth} overlap side="end" width={width} />
  </section>
}

function OriginSteps({ source, start }: { source: OriginSource; start: HistoryCursor }) {
  const t = useT()
  const history = useLineHistory(source.sessionId, source.projectId, source.iid, start)
  const [latest, ...earlier] = history.steps
  return <>
    {latest ? <OriginStep first source={source} step={latest} /> : null}
    {earlier.length ? <>
      <GroupLabel as="h3" className={styles.earlier}>{t('review.origin.earlier')}</GroupLabel>
      <ol className={styles.steps}>
        {earlier.map((step, index) => <li key={`${step.commit.commitId}:${index}`}><OriginStep source={source} step={step} /></li>)}
      </ol>
    </> : null}
    <div className={styles.end}>
      {history.loading ? <StatusText role="status" size="sm">{t('review.history.loading')}</StatusText> : null}
      {history.error ? <Alert action={<Button tone="neutral" onClick={history.loadMore}>{t('review.history.retry')}</Button>} tone="warning">{t('review.history.error', { message: history.error })}</Alert> : null}
      {history.stop ? <StatusText role="status" size="sm">{t(`review.history.stop.${history.stop}`)}</StatusText> : null}
      {history.canLoadMore && history.steps.length ? <Button onClick={history.loadMore} variant="outline">{t('review.history.older')}</Button> : null}
    </div>
  </>
}

/** Those that brought a commit first. GitLab gives the newest first, which is often one that merged many others again, as for a release. */
function byMerge(related: readonly AssociatedMergeRequest[]) {
  return [...related].sort((a, b) => Number(b.state === 'merged') - Number(a.state === 'merged')
    || (a.mergedAt ?? '').localeCompare(b.mergedAt ?? '') || Number(a.iid) - Number(b.iid))
}

/** One change of the lines, named by the merge request that brought it, or else by its commit. The name opens what it names. */
function OriginStep({ first = false, source, step }: { first?: boolean; source: OriginSource; step: HistoryStep }) {
  const t = useT()
  const detail = useId()
  const name = useId()
  const [open, setOpen] = useState(first)
  const [othersOpen, setOthersOpen] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const { projectId, projectUrl, sessionId } = source
  const sha = step.commit.commitId
  const relatedQuery: CommitMergeRequestsQuery = { kind: 'commitMergeRequests', projectId, sha }
  const related = useGitLabQuery(sessionId, relatedQuery)
  const messageQuery: RepositoryCommitQuery | null = open ? { kind: 'repositoryCommit', projectId, sha } : null
  const message = useGitLabQuery(sessionId, messageQuery)
  // The message's first line is the title; the rest is shown as it was written.
  const reason = message.data?.message?.split('\n').slice(1).join('\n').trim()
  const isShown = (mr: { iid: string; projectId: string }) => mr.projectId === projectId && mr.iid === source.iid
  const inThisMr = related.data?.some(isShown) ?? false
  const elsewhere = byMerge(related.data?.filter((mr) => !isShown(mr)) ?? [])
  // A commit of the MR on screen can be in others too; there it is read as a commit of this one.
  const mergeRequest = inThisMr ? undefined : elsewhere[0]
  const others = elsewhere.filter((mr) => mr !== mergeRequest)
  const commitTitle = step.commit.title || t('review.blame.noMessage')

  // The URLs of a commit and an MR open their screens in the app, where links open in place.
  const { open: openInApp } = useMarkdownLinks()
  const show = (url: string) => {
    if (openInApp) {
      openInApp(url)
      return
    }
    setOpenError(null)
    void openGitLabUrl(sessionId, url).catch((error: unknown) => setOpenError(error instanceof Error ? error.message : t('review.blame.openError')))
  }

  const commitPage = projectUrl && commitUrl(projectUrl, sha)
  const page = mergeRequest?.webUrl ?? commitPage
  const title = mergeRequest ? mrName(mergeRequest) : commitTitle

  return <Surface divider="bottom">
    <ItemTitle className={styles.stepName} id={name} size="sm" wrap="anywhere">{page ? <TextLink onClick={() => show(page)}>{title}</TextLink> : title}</ItemTitle>
    <Pressable aria-controls={open ? detail : undefined} aria-describedby={name} aria-expanded={open} className={styles.stepToggle} onClick={() => setOpen(!open)}>
      <Meta wrap="anywhere">
        {inThisMr ? `${t('review.origin.thisMr')} · ` : ''}{step.commit.authorName || t('review.blame.unknownAuthor')} · {step.commit.committedAt ? <RelativeTime value={step.commit.committedAt} /> : t('review.blame.unknownTime')}
      </Meta>
      {open ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
    </Pressable>
    {open ? <div className={styles.stepDetail} id={detail}>
      {mergeRequest ? <Body wrap="anywhere">{commitPage ? <TextLink onClick={() => show(commitPage)}>{shortSha(sha)}</TextLink> : shortSha(sha)} {commitTitle}</Body> : null}
      {reason ? <Body className={styles.reason} tone="muted" wrap="anywhere">{reason}</Body> : null}
      {message.error && !message.data ? <StatusText role="status" size="sm" tone="warning">{t('review.origin.messageError', { message: message.error.message })}</StatusText> : null}
      {step.segments.length ? step.segments.map((segment, index) => <StepSegment key={index} lines={segment} step={step} />)
        : <StatusText size="sm">{t('review.history.noSegments')}</StatusText>}
      {related.error && !related.data ? <StatusText role="status" size="sm" tone="warning">{t('review.blame.relatedError', { message: related.error.message })}</StatusText> : null}
      {others.length ? <div>
        <Pressable aria-expanded={othersOpen} className={styles.others} onClick={() => setOthersOpen(!othersOpen)}>
          <Meta>{t('review.origin.otherMrs', { count: others.length })}</Meta>
          {othersOpen ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
        </Pressable>
        {othersOpen ? <ul className={styles.otherList}>
          {others.map((mr) => <Meta as="li" key={`${mr.projectId}:${mr.iid}`} wrap="anywhere"><TextLink onClick={() => show(mr.webUrl)}>{mrName(mr)}</TextLink></Meta>)}
        </ul> : null}
      </div> : null}
    </div> : null}
    {openError ? <div className={styles.end}><Alert tone="warning">{openError}</Alert></div> : null}
  </Surface>
}

const mrName = (mr: AssociatedMergeRequest) => `!${mr.iid} ${mr.title}`

/** The lines of a long change shown at first, so that what came before it stays in reach. */
const SEGMENT_LINES = 12

/** A part of the change in the code style of the diff, without line numbers; the followed lines carry the accent bar. */
function StepSegment({ lines, step }: { lines: ParsedLine[]; step: HistoryStep }) {
  const t = useT()
  const [whole, setWhole] = useState(false)
  const tokens = useDiffTokens(lines, languageForPath(step.path), true)
  const shown = whole || lines.length <= SEGMENT_LINES + 1 ? lines : lines.slice(0, SEGMENT_LINES)
  return <><Surface divider={['top', 'right', 'bottom', 'left']} aria-label={t('review.history.change')} className={styles.segment} role="group">
    {shown.map((line, index) => <CodeGrid layout="excerpt" className={segmentLineClass} data-compact="true" data-followed={isFollowedLine(line, step) ? 'true' : undefined} data-kind={line.kind} key={`${line.oldLine ?? ''}:${line.newLine ?? ''}:${index}`}>
      <span aria-hidden className={grid.prefix}>{line.prefix}</span>
      <span className={`${grid.excerptCode} ${syntaxColors}`}>{renderCode(tokens[index], '')}</span>
    </CodeGrid>)}
  </Surface>
    {shown.length < lines.length ? <TextLink className={styles.alignStart} onClick={() => setWhole(true)}>{t('review.fold.expand', { count: lines.length - shown.length })}</TextLink> : null}
  </>
}

const segmentLineClass = textClass('code', { tone: 'ink' })
