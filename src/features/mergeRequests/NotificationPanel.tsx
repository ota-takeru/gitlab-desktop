import { useAccumulatedPages } from '../shared/usePagedRead'
import { Freshness, ReadView } from '../../components/ReadView'
import { LoadMore } from '../../components/LoadMore'
import { ListRowsProvider, useRovingRow, useWorkspaceLists } from '../../app/commands/rows'
import AlternateEmailRoundedIcon from '../../ui/icons/AlternateEmailRounded'
import BlockRoundedIcon from '../../ui/icons/BlockRounded'
import BookmarkBorderRoundedIcon from '../../ui/icons/BookmarkBorderRounded'
import CancelOutlinedIcon from '../../ui/icons/CancelOutlined'
import ChatBubbleOutlineRoundedIcon from '../../ui/icons/ChatBubbleOutlineRounded'
import CheckCircleOutlineRoundedIcon from '../../ui/icons/CheckCircleOutlineRounded'
import CommitRoundedIcon from '../../ui/icons/CommitRounded'
import DoneRoundedIcon from '../../ui/icons/DoneRounded'
import ErrorOutlineRoundedIcon from '../../ui/icons/ErrorOutlineRounded'
import HowToRegOutlinedIcon from '../../ui/icons/HowToRegOutlined'
import MergeRoundedIcon from '../../ui/icons/MergeRounded'
import NotificationsNoneRoundedIcon from '../../ui/icons/NotificationsNoneRounded'
import PersonSearchOutlinedIcon from '../../ui/icons/PersonSearchOutlined'
import RateReviewOutlinedIcon from '../../ui/icons/RateReviewOutlined'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import RemoveCircleOutlineRoundedIcon from '../../ui/icons/RemoveCircleOutlineRounded'
import ReplayRoundedIcon from '../../ui/icons/ReplayRounded'
import WarningAmberRoundedIcon from '../../ui/icons/WarningAmberRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Pressable } from '../../ui/Pressable'
import styles from './NotificationPanel.module.css'
import { Popover, PopoverPopup, PopoverTrigger } from '../../ui/Popover'
import type { VirtualElement } from '../../ui/overlayPlace'
import { IconButton } from '../../ui/IconButton'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import { Tooltip } from '../../ui/Tooltip'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type ReactElement, type RefObject } from 'react'
import { ClientNavItem } from '../../components/ClientNavItem'
import { useNotify } from '../../components/feedbackContext'
import { RovingRows } from '../../app/commands/RovingRows'
import { NotificationBellIcon, NotificationCount } from '../../components/NotificationBellIcon'
import { PaneEmpty } from '../../components/Pane'
import { RelativeTime } from '../../components/RelativeTime'
import { StateIcon, type StateIconTone } from '../../components/StateIcon'
import { useT } from '../../i18n/useT'
import { setAppBadge } from '../../lib/appBadge'
import { countLabel } from '../../lib/notificationCount'
import { normalizeGitLabError, queryGitLab } from '../../lib/gitlab'
import { mentionsUser } from '../../lib/mentionRanges'
import type { GitLabCommandError, GitLabSession, GitLabTodo, TodosQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { usePersonalWorkspace, type MrRef } from '../shared/personalWorkspace'
import { useGitLabMutation } from '../shared/useGitLabMutation'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import type { MergeRequestTarget } from '../shared/useOpenMarkdownLink'
import { todoNoteId } from './activityFeed'
import { useLoadedActivity } from './activityStore'
import { entryOf, groupNotifications, leadingKind, needsAttention, notificationLineText, notificationTarget, readWithComment, type NotificationEntry, type NotificationGroup, type NotificationKind, type NotificationLine } from './notificationGroups'
import { forgetDoneTodos, isNotificationTodo, isTodoUnread, markNotificationRead, readTodos, useLoadedMergeRequestNotifications } from './todoCache'
import { Media, Row } from '../../ui/Row'
import { Stack, Surface } from '../../ui/Surface'
import { GroupLabel, ItemTitle, Meta, SectionHeading, StatusText } from '../../ui/Text'

// Each kind has its own shape, so a stack of notifications can be scanned without reading; the line says it in words.
const icons: Record<NotificationKind, ReactElement> = {
  approvalRequired: <HowToRegOutlinedIcon />, approved: <CheckCircleOutlineRoundedIcon />, buildFailed: <ErrorOutlineRoundedIcon />, changesRequested: <RateReviewOutlinedIcon />, closed: <CancelOutlinedIcon />, comment: <ChatBubbleOutlineRoundedIcon />, marked: <BookmarkBorderRoundedIcon />,
  mentioned: <AlternateEmailRoundedIcon />, merged: <MergeRoundedIcon />, mergeTrainRemoved: <WarningAmberRoundedIcon />, pushed: <CommitRoundedIcon />, reopened: <ReplayRoundedIcon />, reviewed: <RateReviewOutlinedIcon />, reviewRequested: <PersonSearchOutlinedIcon />, unapproved: <RemoveCircleOutlineRoundedIcon />, unmergeable: <BlockRoundedIcon />,
}
// What blocks the MR stands out from requests and mentions.
const tones: Partial<Record<NotificationKind, StateIconTone>> = { approved: 'success', buildFailed: 'danger', changesRequested: 'warning', closed: 'neutral', merged: 'success', mergeTrainRemoved: 'warning', pushed: 'neutral', reopened: 'neutral', unapproved: 'warning', unmergeable: 'danger' }

/**
 * The notifications by MR: the unread ones, or with `done` (the To-Dos done in GitLab) the read ones. The MR events
 * come beside the To-Dos. A comment mentioning the user is left to its To-Do, pending or done, so reading it never
 * brings the comment back; one a To-Do is about otherwise (a group mention) is left to it too.
 */
function useNotificationGroups(session: GitLabSession | null, pending: GitLabTodo[], done?: GitLabTodo[]): NotificationGroup[] {
  const workspace = usePersonalWorkspace(session, 'notifications')
  const loaded = useLoadedActivity(session?.id ?? null)
  const username = session?.user.username ?? ''
  return useMemo(() => {
    const read = done !== undefined
    const todos = [...done ?? [], ...pending.filter((todo) => isTodoUnread(todo, workspace) !== read)]
    const fromTodos = new Set([...done ?? [], ...pending].map(todoNoteId))
    const activity = workspace.settings.showActivity ? loaded.filter((item) => !fromTodos.has(item.id)
      && !(item.kind === 'comment' && username && mentionsUser(item.note.body, username))
      && workspace.isActivityUnread(item, item.createdAt, item.kind === 'comment' ? item.id : null) !== read) : []
    return groupNotifications([...todos.map((todo) => ({ todo })), ...activity.map((item) => ({ activity: item }))])
  }, [done, loaded, pending, username, workspace])
}

const noTodos: GitLabTodo[] = []

/**
 * The navigation's notification button. The count sits inside the bell, and
 * the notifications open as a stack over the page rather than as a place.
 * The stack opens beside `navigationWidth`, the width the navigation settles at
 * (a peeked navigation folds as the stack opens), level with the button's foot.
 */
export function NotificationNavItem({ collapsed, navigationWidth, onOpen, onOpenChange }: { collapsed: boolean; navigationWidth: number; onOpen: (ref: MrRef, target: MergeRequestTarget) => void; onOpenChange?: (open: boolean) => void }) {
  const t = useT()
  const { session } = useConnection()
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Measured whenever the stack is placed, also after the window is resized, so it follows the button.
  const anchor = useMemo((): VirtualElement => ({
    getBoundingClientRect: () => {
      const button = buttonRef.current
      const left = (button?.closest('aside')?.getBoundingClientRect().left ?? 0) + navigationWidth
      const bottom = button?.getBoundingClientRect().bottom ?? 0
      return new DOMRect(left, bottom, 0, 0)
    },
  }), [navigationWidth])
  const changeOpen = (next: boolean) => {
    setOpen(next)
    onOpenChange?.(next)
  }
  const close = () => changeOpen(false)
  // The first page is the count, shared with the panel's first page and the desktop notifications.
  const query = session ? ({ kind: 'todos' as const, page: 1 }) : null
  const result = useGitLabQuery(session?.id ?? null, query)
  const todos = useMemo(() => result.data?.filter(isNotificationTodo) ?? noTodos, [result.data])
  // The MRs with something for the user, not the events: a review of eight comments is one thing to look at.
  const count = useNotificationGroups(session, todos).filter((group) => group.attention).length
  const more = result.snapshot?.nextPage != null
  useEffect(() => { setAppBadge(count, count || more ? countLabel(count, more) : '') }, [count, more])
  useEffect(() => () => setAppBadge(0, ''), [])
  const title = count || more ? t(more ? 'mrList.notifications.navTitleMore' : 'mrList.notifications.navTitle', { count }) : t('mrList.notifications.title')
  return <Popover onOpenChange={changeOpen} open={open && Boolean(session)}>
    <ClientNavItem collapsed={collapsed} disabled={!session} place="notifications" icon={<NotificationBellIcon count={count} more={more} withCount={collapsed} />} label={t('mrList.notifications.title')} selected={open} title={title} trailing={<NotificationCount count={count} more={more} />} trigger={(button) => <PopoverTrigger ref={buttonRef}>{button}</PopoverTrigger>} />
    <PopoverPopup anchor={anchor} className={styles.panel} label={t('mrList.notifications.title')} side="top">
      {session ? <NotificationStack onOpen={(ref, target) => { close(); onOpen(ref, target) }} sessionId={session.id} /> : null}
    </PopoverPopup>
  </Popover>
}

/**
 * Reads notifications of one MR on this device: comments where the MR list counts unread comments, the other events
 * up to the newest of them. A To-Do about no comment is read by marking it done in GitLab alone.
 */
function readOnDevice(workspace: ReturnType<typeof usePersonalWorkspace>, ref: MrRef, entries: NotificationEntry[]) {
  const comments = entries.flatMap((entry) => {
    const id = readWithComment(entry)
    const { author, createdAt } = entryOf(entry)
    return id ? [{ author, createdAt, id, system: false }] : []
  })
  if (comments.length) workspace.markRead(ref, comments)
  const events = entries.flatMap((entry) => entry.activity && entry.activity.kind !== 'comment' ? [entry.activity.createdAt] : [])
  const latest = events.sort((left, right) => Date.parse(right) - Date.parse(left))[0]
  if (latest) workspace.markActivityRead(ref, latest)
}

/** Scrolling, or reading every notification, goes through at most this many pages of GitLab's To-Dos (100 each). */
const MAX_PAGES = 10
/** Reads sent at once; each also asks GitLab whether the To-Do is still pending. */
const MARK_ALL_PARALLEL = 4

/** GitLab's pending To-Dos are the unread notifications and its done To-Dos the read ones. */
function todosQuery(page: number, read: boolean): TodosQuery {
  return read ? { kind: 'todos', page, done: true } : { kind: 'todos', page }
}

function NotificationStack({ onOpen, sessionId }: { onOpen: (ref: MrRef, target: MergeRequestTarget) => void; sessionId: string }) {
  const t = useT()
  const queryClient = useQueryClient()
  const notify = useNotify()
  const { session } = useConnection()
  const workspace = usePersonalWorkspace(session, 'notifications')
  const [marking, setMarking] = useState<{ done: number; total: number | null } | null>(null)
  // Read notifications stay in GitLab as done To-Dos, so they can be looked back on.
  const [read, setRead] = useState(false)
  const query = todosQuery(1, read)
  const result = useGitLabQuery(sessionId, query)
  // Some of the read notifications are still pending in GitLab, read here by showing their MR.
  const firstPending = useGitLabQuery(sessionId, todosQuery(1, false))
  // The pages after the first, loaded as the stack is scrolled to its end.
  const { pages: later, refresh: resetPages, loadNext } = useAccumulatedPages(sessionId, query, MAX_PAGES - 1, true)
  const morePages = later.length
  const showRead = (next: boolean) => {
    setRead(next)
    resetPages()
  }
  const last = later.length ? later[later.length - 1] : null
  const nextPage = last ? last.snapshot?.nextPage ?? null : result.snapshot?.nextPage ?? null
  // GitLab's pages shift as notifications are read, so one may come again on the next page.
  const notifications = useMemo(() => {
    const seen = new Set<string>()
    const pages = [result.data, ...later.map(page => page.data)]
    return pages.flatMap((data) => data ?? []).filter((todo) => isNotificationTodo(todo) && !seen.has(todo.id) && Boolean(seen.add(todo.id)))
  }, [result.data, later])
  const pending = useMemo(() => firstPending.data?.filter(isNotificationTodo) ?? noTodos, [firstPending.data])
  const groups = useNotificationGroups(session, read ? pending : notifications, read ? notifications : undefined)
  // The read ones are looked back on in the order they came; the unread ones start with what is for the user.
  const main = read ? groups : groups.filter((group) => group.attention)
  const quiet = read ? [] : groups.filter((group) => !group.attention)
  const shown = result.data !== null
  const loadingMore = Boolean(last?.loading) || (morePages > 0 && !last)
  const loadMore = nextPage !== null && !loadingMore && !last?.error && morePages + 1 < MAX_PAGES ? loadNext : undefined
  const scrollRef = useRef<HTMLDivElement>(null)
  const lists = useWorkspaceLists()
  const markRead = (group: NotificationGroup, entries: NotificationEntry[]) => {
    readOnDevice(workspace, group.ref, entries)
    void readTodos(queryClient, notify, sessionId, entries.flatMap((entry) => entry.todo ? [entry.todo] : []))
  }
  // Opening a card reads what its MR's page says by itself. The comments are read as they are shown, so those not reached stay unread.
  const open = (group: NotificationGroup) => {
    if (!read) markRead(group, group.entries.filter((entry) => readWithComment(entry) === null))
    onOpen(group.ref, notificationTarget(group))
  }
  // The card goes, so the focus moves on to the next one, or to the one before at the end.
  const dismiss = (group: NotificationGroup) => {
    const cards = [...main, ...quiet]
    const index = cards.indexOf(group)
    const next = cards[index + 1] ?? cards[index - 1]
    if (!next || !lists.navigation.focusRow(next.key)) scrollRef.current?.focus()
    markRead(group, group.entries)
  }
  // Every page, not only those scrolled to. Each read goes under its MR's write record, so a failed
  // or unknown one never hides the others; the list is reloaded once at the end.
  const markAllRead = async () => {
    // `workspace` stays as it was when the button was pressed, so what is read here next still counts as unread below.
    for (const group of groups) readOnDevice(workspace, group.ref, group.entries)
    setMarking({ done: 0, total: null })
    const walked = await readNotificationTodos(sessionId).then((targets) => ({ targets: targets.filter((todo) => isTodoUnread(todo, workspace)) }), (caught: unknown) => ({ caught }))
    if ('caught' in walked) {
      setMarking(null)
      notify({ message: t('mrList.notifications.loadFailed', { error: normalizeGitLabError(walked.caught).message }), severity: 'error' })
      return
    }
    const { targets } = walked
    const all = groupNotifications([...groups.flatMap((group) => group.entries), ...targets.map((todo) => ({ todo }))])
    for (const group of all) readOnDevice(workspace, group.ref, group.entries)
    const read: string[] = []
    let failed = 0
    let cursor = 0
    setMarking({ done: 0, total: targets.length })
    const worker = async () => {
      while (cursor < targets.length) {
        const todo = targets[cursor]
        cursor += 1
        if (await markNotificationRead(null, sessionId, todo)) read.push(todo.id)
        else failed += 1
        setMarking({ done: read.length + failed, total: targets.length })
      }
    }
    await Promise.all(Array.from({ length: Math.min(MARK_ALL_PARALLEL, targets.length) }, worker))
    resetPages()
    forgetDoneTodos(queryClient, sessionId, read)
    setMarking(null)
    notify(failed
      ? { message: t('mrList.notifications.markedSome', { failed, read: read.length }), severity: 'warning' }
      : { message: t('mrList.notifications.markedAll', { count: all.length }), severity: 'success' })
  }
  return <>
    <Surface renderAs={Row} divider="bottom" className={styles.header} gap={8}>
      <SectionHeading>{t('mrList.notifications.title')}</SectionHeading>
      <ToggleGroup required size="sm" disabled={marking !== null} label={t('mrList.notifications.show')} onValueChange={(next) => showRead(next === 'read')} value={read ? 'read' : 'unread'}>
        <ToggleGroupItem value="unread">{t('mrList.notifications.unread')}</ToggleGroupItem>
        <ToggleGroupItem value="read">{t('mrList.notifications.read')}</ToggleGroupItem>
      </ToggleGroup>
      <StatusText aria-live="polite" as="span" className={styles.count} size="sm" truncate>
        {shown ? <>{t(nextPage !== null ? 'mrList.notifications.countMore' : 'mrList.notifications.count', { count: main.length })}<Freshness state={result} prefix=" · " /></> : result.loading ? t('mrList.notifications.loading') : null}
      </StatusText>
      {read ? null : <Button disabled={!shown || !groups.length || marking !== null} onClick={() => void markAllRead()}>{marking ? marking.total === null ? t('mrList.notifications.checking') : t('mrList.notifications.marking', { done: marking.done, total: marking.total }) : t('mrList.notifications.markAll')}</Button>}
      <Tooltip content={t('mrList.notifications.refresh')}><span><IconButton label={t('mrList.notifications.refreshAria')} disabled={result.loading || result.refreshing} onClick={() => { resetPages(); result.refresh() }}><RefreshRoundedIcon /></IconButton></span></Tooltip>
    </Surface>
    <div className={styles.scroll} ref={scrollRef} tabIndex={-1}>
      <ReadView state={result}
        failed={error => <Alert action={<Button tone="neutral" onClick={result.refresh}>{t('mrList.notifications.retry')}</Button>} tone="danger" className={styles.insetAlert}>{error.message}</Alert>}
        warning={error => <Alert action={<Button tone="neutral" onClick={result.refresh}>{t('mrList.notifications.retry')}</Button>} tone="warning" className={styles.insetAlert}>{t('mrList.notifications.staleError', { error: error.message })}</Alert>}>
        {() => <ListRowsProvider value={lists.register}>
          {groups.length === 0 && nextPage === null ? read
            ? <PaneEmpty description={t('mrList.notifications.emptyReadDescription')} icon={<NotificationsNoneRoundedIcon />} title={t('mrList.notifications.emptyReadTitle')} />
            : <PaneEmpty description={t('mrList.notifications.emptyDescription')} icon={<NotificationsNoneRoundedIcon />} title={t('mrList.notifications.emptyTitle')} /> : null}
          {main.length ? <RovingRows aria-label={t('mrList.notifications.title')} className={styles.cards} order={main.map(group => group.key)}>
            {main.map((group) => <NotificationCard disabled={marking !== null} group={group} key={group.key} onOpen={() => open(group)} onRead={read ? undefined : () => dismiss(group)} />)}
          </RovingRows> : null}
          {shown && (nextPage !== null || morePages > 0) ? <MoreNotifications capped={nextPage !== null && morePages + 1 >= MAX_PAGES} cappedNote={read ? '' : t('mrList.notifications.more.readForMore')} error={last?.error ?? null} loading={loadingMore} onLoad={loadMore} onRetry={() => last?.refresh()} rootRef={scrollRef} /> : null}
          {quiet.length ? <Surface divider={main.length ? 'top' : undefined}>
            <GroupLabel as="h3" className={styles.quietLabel} id="notifications-quiet">{t('mrList.notifications.quiet')}</GroupLabel>
            <RovingRows aria-labelledby="notifications-quiet" className={styles.cards} order={quiet.map(group => group.key)}>
              {quiet.map((group) => <NotificationCard disabled={marking !== null} group={group} key={group.key} onOpen={() => open(group)} onRead={() => dismiss(group)} />)}
            </RovingRows>
          </Surface> : null}
        </ListRowsProvider>}
      </ReadView>
    </div>
  </>
}

/**
 * The end of the stack: the next page loads when it comes near the bottom of the panel, or
 * from the button for keyboard use. Its height stays the same while loading so the cards do not move.
 */
function MoreNotifications({ capped, cappedNote, error, loading, onLoad, onRetry, rootRef }: { capped: boolean; cappedNote: string; error: GitLabCommandError | null; loading: boolean; onLoad?: () => void; onRetry: () => void; rootRef: RefObject<HTMLDivElement | null> }) {
  const t = useT()
  return (
    <LoadMore className={styles.more} rootRef={rootRef} rootMargin="0px 0px 240px 0px" onLoad={onLoad}>
      {error ? <Alert action={<Button tone="neutral" onClick={onRetry}>{t('mrList.notifications.retry')}</Button>} tone="danger" className={styles.inlineAlert}>{t('mrList.notifications.more.error', { error: error.message })}</Alert>
        : loading ? <StatusText as="span" role="status" size="sm">{t('mrList.notifications.more.loading')}</StatusText>
          : capped ? <StatusText as="span" size="sm">{t('mrList.notifications.more.capped', { count: MAX_PAGES * 100, note: cappedNote })}</StatusText>
            : onLoad ? <Button onClick={onLoad}>{t('mrList.notifications.more.load')}</Button>
              : <StatusText as="span" size="sm">{t('mrList.notifications.more.all')}</StatusText>}
    </LoadMore>
  )
}

/** The lines of a card; the rest are counted. */
const MAX_LINES = 3

/**
 * One MR's notifications as one card: the MR, then who did what in a line each. The card opens at what its first
 * line says, whose comment it quotes; the button in its corner reads them all without opening the MR.
 */
function NotificationCard({ disabled, group, onOpen, onRead }: { disabled: boolean; group: NotificationGroup; onOpen: () => void; onRead?: () => void }) {
  const t = useT()
  const itemRef = useRef<HTMLLIElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useRovingRow(itemRef, buttonRef, onOpen, disabled, false, group.key)
  const { attention, createdAt, lines, projectLabel, ref, title } = group
  const hidden = lines.length - MAX_LINES
  const quote = attention ? lines[0].comment?.body : undefined
  return <Surface renderAs="li" ref={itemRef} outline={attention ? 'panel' : undefined} className={attention ? `${styles.card} ${styles.raised}` : styles.card}>
    <Pressable ref={buttonRef} className={styles.open} data-list-row="true" disabled={disabled} onClick={onOpen}>
      <Row className={onRead ? `${styles.cardHeading} ${styles.besideButton}` : styles.cardHeading} gap={4}>
        <Meta className={styles.where} truncate>{projectLabel} !{ref.iid}</Meta>
        {/* When the newest notification arrived, not when the MR changed. */}
        <RelativeTime value={createdAt} />
      </Row>
      <ItemTitle lines={2} size="sm" tone={attention ? undefined : 'muted'} weight={attention ? undefined : 'regular'}>{title}</ItemTitle>
      {/* However many lines there are, the card's height stays on the grid. */}
      <Stack>
        {lines.slice(0, MAX_LINES).map((line) => <NotificationLineRow key={line.key} line={line} quote={line === lines[0] ? quote : undefined} />)}
        {hidden > 0 ? <Meta className={styles.indented} tone="primary" weight="bold">{t('mrList.notifications.others', { count: hidden })}</Meta> : null}
      </Stack>
    </Pressable>
    {onRead ? <IconButton className={styles.read} disabled={disabled} label={t('mrList.notifications.markCard', { iid: ref.iid })} onClick={onRead} size="sm" tooltip><DoneRoundedIcon /></IconButton> : null}
  </Surface>
}

/** One person's doings or one state in words, after the icon of the most important of them. */
function NotificationLineRow({ line, quote }: { line: NotificationLine; quote?: string }) {
  const t = useT()
  const text = notificationLineText(t, line)
  const kind = line.review && leadingKind(line) === 'comment' ? 'reviewed' : leadingKind(line)
  return <>
    <Row align="top" gap={8}>
      <Media aria-hidden line="meta"><StateIcon icon={icons[kind]} label={text} tone={tones[kind] ?? 'info'} /></Media>
      <Meta className={styles.lineText} lines={2} tone={line.attention ? 'ink' : 'muted'}>{text}</Meta>
    </Row>
    {quote ? <Meta className={styles.indented} lines={2}>{quote}</Meta> : null}
  </>
}

/**
 * The MR view's button while a comment there is unread that the bell counts the MR for. It reads what is left, as the
 * button of its card does. The other events are read as the MR shows, so for them it would only appear and go.
 */
export function MarkNotificationReadButton({ iid, projectId }: { iid: string; projectId: string }) {
  const t = useT()
  const { session } = useConnection()
  const sessionId = session?.id ?? null
  const queryClient = useQueryClient()
  const notify = useNotify()
  const workspace = usePersonalWorkspace(session, 'notifications')
  const group = useNotificationGroups(session, useLoadedMergeRequestNotifications(sessionId, projectId, iid)).find(({ ref }) => ref.iid === iid && ref.projectId === projectId)
  const mutation = useGitLabMutation(sessionId, JSON.stringify({ iid, projectId }))
  if (!sessionId || !group?.entries.some((entry) => needsAttention(entry) && readWithComment(entry) !== null)) return null
  const markRead = () => {
    readOnDevice(workspace, group.ref, group.entries)
    void readTodos(queryClient, notify, sessionId, group.entries.flatMap((entry) => entry.todo ? [entry.todo] : []))
  }
  return <Tooltip content={t('mergeRequest.detail.markRead')}><span><Button disabled={mutation.isLocked} onClick={markRead} icon={<DoneRoundedIcon />} variant="outline">{t('mrList.notifications.markOne')}</Button></span></Tooltip>
}

/** Every To-Do shown as a notification, page after page up to MAX_PAGES. */
async function readNotificationTodos(sessionId: string): Promise<GitLabTodo[]> {
  const targets: GitLabTodo[] = []
  let next: number | null = 1
  for (let walked = 0; next !== null && walked < MAX_PAGES; walked += 1) {
    const pageQuery: TodosQuery = todosQuery(next, false)
    const snapshot = await queryGitLab({ mode: 'network', query: pageQuery, sessionId })
    targets.push(...(snapshot?.data ?? []).filter(isNotificationTodo))
    next = snapshot?.nextPage ?? null
  }
  return targets
}
