import { createPreference } from './preferences/store'
import { CommandRegistry } from './commands/CommandRegistry'
import { useWorkspaceLists, ListRowsProvider } from './commands/rows'
import { PeekingNavigation } from './shell/sidebar'
import { useSidebar, SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_WIDTH } from './shell/useSidebar'
import { ScreenStack } from './stack/ScreenStack'
import { TimingRecorder } from './timing/TimingRecorder'
import { clearTimings } from '../lib/timings/recorder'
import { useSessionLocation } from './session/useSessionLocation'
import { back, currentHash, navigate as navigateTo, takeFocus, useIsSelected } from './router/navigation'
import { destination, locationFor, parseLocation, parseSelection, parseTab, screenKey, withoutSelection, type Params, type Route } from './router/location'
import { focusSearchField } from './router/focus'
import { SettingsPage } from '../features/settings/SettingsPage'
import { MergeRequestRoute } from '../features/mergeRequests/MergeRequestRoute'
import MenuOpenRoundedIcon from '../ui/icons/MenuOpenRounded'
import MenuRoundedIcon from '../ui/icons/MenuRounded'
import RateReviewOutlinedIcon from '../ui/icons/RateReviewOutlined'
import SettingsOutlinedIcon from '../ui/icons/SettingsOutlined'
import SourceOutlinedIcon from '../ui/icons/SourceOutlined'
import LinkRoundedIcon from '../ui/icons/LinkRounded'
import { Banner } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Dialog, DialogBody } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import { NavList } from '../ui/NavList'
import { Pressable } from '../ui/Pressable'
import { Surface } from '../ui/Surface'
import { navItem } from '../ui/navItem'
import { delayedReveal } from '../components/paneMotion'
import styles from './shell/workspace.module.css'
import { Meta, PaneTitle, StatusText } from '../ui/Text'
import { Tab } from '../ui/Tabs'
import { Tooltip } from '../ui/Tooltip'
import { focusManager, QueryCache, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClientNavItem } from '../components/ClientNavItem'
import { LocationTabs } from '../components/LocationTabs'
import { PaneEmpty, PaneNavigation } from '../components/Pane'
import { remeasureRelativeTimes } from '../components/relativeTimeClock'
import { MarkdownLinkProvider } from '../components/MarkdownLinks'
import { StatusBar } from '../components/StatusBar'
import { UpdatePanel, UpdateSidebarButton } from '../components/UpdatePanel'
import { translate, type MessageKey } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import { getRuntimeInfo, isTauri } from '../lib/runtime'
import type { UnsentTarget } from '../lib/windowSafety'
import type { GitLabCommandError, GitLabSnapshot, MergeRequest, Project } from '../types/gitlab'
import type { ColorMode, ColorPreference } from '../features/colorMode'
import { reportGitLabConnectivity, resetGitLabConnectivity, useDeviceOffline, useGitLabConnectivity } from '../features/connectivity'
import { KeyboardShortcutsDialog } from '../features/KeyboardShortcutsDialog'
import { ConnectionProvider } from '../features/connections/ConnectionProvider'
import { useConnection } from '../features/connections/connectionContext'
import { ConnectionView } from '../features/connections/ConnectionView'
import type { ReviewTab } from '../features/mergeRequests/MergeRequestDetail'
import { clearComposerBuffers } from '../features/mergeRequests/composerBuffers'
import { WindowCloseProtection } from '../components/WindowCloseProtection'
import { AppFrame } from './shell/AppFrame'
import { Screen, TopBar } from './shell/Screen'
import { MergeRequestList } from '../features/mergeRequests/MergeRequestList'
import { BranchList } from '../features/projects/BranchList'
import type { CodeLocation } from '../features/projects/CodeBrowser'
import { CommitHistory, type HistoryLocation } from '../features/projects/CommitHistory'
import { ProjectView } from '../features/projects/ProjectView'
import { ProjectOverview } from '../features/projects/ProjectOverview'
import { NotificationNavItem } from '../features/mergeRequests/NotificationPanel'
import { MergeRequestTabs } from '../features/mergeRequests/MergeRequestTabs'
import { OpenMergeRequestDialog } from '../features/mergeRequests/OpenMergeRequestDialog'
import { personalQueueFor } from '../features/mergeRequests/personalQueue'
import { closeStaleTabs, lastMergeRequestScreen, mrRefKey, openWorkspaceTab, STALE_TAB_MS, usePersonalWorkspace, useWorkspaceTabs, type MrRef } from '../features/shared/personalWorkspace'
import { WorkspaceMonitor } from '../features/shared/WorkspaceMonitor'
import { QueryRefreshPolicy, QueryRetention, useQueryRefreshAllowed } from '../features/shared/QueryRefreshPolicy'
import { MemoryPressure, useMemoryPressureReading } from '../features/shared/MemoryPressure'
import { clearParsedMarkdown } from '../components/parsedMarkdown'
import { clearMermaidDiagrams } from '../lib/mermaidDiagram'
import { clearDiffTokenCache } from '../features/mergeRequests/diffTokenCache'
import { AutoUpdateSafetyProvider } from '../features/shared/AutoUpdateSafety'
import { useAutoUpdateAllowed } from '../components/autoUpdateSafetyContext'
import { GitLabUserAvatar } from '../features/shared/GitLabUserAvatar'
import { useOpenMarkdownLink, type MergeRequestTarget } from '../features/shared/useOpenMarkdownLink'
import { AttachmentPreviewDialog } from '../features/shared/AttachmentPreviewDialog'
import type { AttachmentLink } from '../lib/attachmentLinks'
import { useDeepLinks } from '../features/shared/useDeepLinks'
import { ResizeHandle } from '../ui/ResizeHandle'
import { UserView, type UserTab } from '../features/users/UserView'
import { clearGitLabMutationStates } from '../features/shared/useGitLabMutation'
import { Row } from '../ui/Row'

/**
 * The MR list's own conditions: the search of all MRs, or one condition on the connected user,
 * switched with the chips under the search field. Notifications open from their own button in the sidebar.
 */
type MergeRequestHubTab = 'waiting' | 'assigned' | 'created' | 'search'

const hubTabs: Array<{ backLabel: MessageKey; value: MergeRequestHubTab }> = [
  { backLabel: 'app.back.search', value: 'search' },
  { backLabel: 'app.back.waiting', value: 'waiting' },
  { backLabel: 'app.back.assigned', value: 'assigned' },
  { backLabel: 'app.back.created', value: 'created' },
]
const HUB_TAB_ORDER_KEY = 'gitlab-desktop:mr-hub-tab-order'

/** The reader's order of the MR list's former tabs; the first one is still where the MR list starts. */
const hubOrder = createPreference('mr-hub-tab-order', raw => {
  const stored: unknown = JSON.parse(raw)
  if (!Array.isArray(stored)) return undefined
  return stored.filter((tab): tab is MergeRequestHubTab => hubTabs.some(entry => entry.value === tab))
}, [] as MergeRequestHubTab[], { scope: 'device', legacy: HUB_TAB_ORDER_KEY })

function readHubTabOrder() {
  return [...hubOrder.get(), ...hubTabs.map(tab => tab.value)]
}

/** Where the MR list starts for each of its conditions. Without the user's ID, "created" falls back to the review queue. */
function hubTabLocation(tab: MergeRequestHubTab, userId: string | undefined): { route: Route; params: Params } {
  if (tab === 'search') return { params: {}, route: 'mrs' }
  if (tab === 'assigned') return { params: { assignee: 'self', state: 'opened' }, route: 'mrs' }
  if (tab === 'created' && userId) return { params: { authorId: userId, state: 'opened' }, route: 'mrs' }
  return { params: { reviewer: 'self', state: 'opened' }, route: 'mrs' }
}

interface ColorPreferenceProps { colorPreference: ColorPreference; onColorPreferenceChange: (preference: ColorPreference) => void }

/**
 * Each finished GitLab query tells the footer whether GitLab was reachable; a refresh that failed but kept saved data
 * still counts as unreachable. Data that arrives also re-measures the relative times, so a refresh shows current ones.
 */
function trackConnectivity() {
  return new QueryCache({
    onError: (error) => reportGitLabConnectivity(error as GitLabCommandError),
    onSuccess: (data) => {
      const loaded = data as { error?: GitLabCommandError | null; snapshot?: GitLabSnapshot<unknown> | null } | undefined
      reportGitLabConnectivity(loaded?.error ?? null, Boolean(loaded?.snapshot))
      remeasureRelativeTimes()
    },
  })
}

// TanStack Query only watches visibilitychange, which does not fire when the user comes back
// from another app whose window covered this one; the window's focus event covers that case.
// The focus state itself is still read from the visibility, so a covered window keeps polling.
focusManager.setEventListener((handleFocus) => {
  const listener = () => handleFocus()
  globalThis.addEventListener('visibilitychange', listener)
  globalThis.addEventListener('focus', listener)
  return () => {
    globalThis.removeEventListener('visibilitychange', listener)
    globalThis.removeEventListener('focus', listener)
  }
})

/** The development fixtures still pass a fixed light/dark mode with a toggle. */
type ClientScreensProps = ColorPreferenceProps | { mode: ColorMode; onModeChange: () => void }

// The review and code screens carry the editor and syntax highlighting, the largest
// part of the code; the list opens without them and they load while the app is idle.
const loadCodeBrowser = () => import('../features/projects/CodeBrowser')
const CodeBrowser = lazy(() => loadCodeBrowser().then(({ CodeBrowser }) => ({ default: CodeBrowser })))

let screensPreloaded = false
/** Loads the code of the screens opened most at start-up, so opening them first does not wait for it. */
function preloadScreens() {
  if (screensPreloaded) return
  screensPreloaded = true
  const idle = globalThis.requestIdleCallback ?? ((callback: () => void) => globalThis.setTimeout(callback, 1))
  idle(() => { void import('../features/mergeRequests/MergeRequestDetail').then(() => idle(() => { void loadCodeBrowser() })).catch(() => undefined) })
}

export function ClientScreens(props: ClientScreensProps) {
  const { colorPreference, onColorPreferenceChange }: ColorPreferenceProps = 'colorPreference' in props
    ? props
    : { colorPreference: props.mode, onColorPreferenceChange: (next) => { if (next !== props.mode && next !== 'system') props.onModeChange() } }
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { gcTime: 15 * 60_000, refetchOnWindowFocus: false, retry: false, staleTime: 30_000 } }, queryCache: trackConnectivity() }))
  useEffect(preloadScreens, [])
  // After a logout or an account switch nothing read or written for the account stays: unsent text,
  // GitLab's answers (avatars and images included) and what was drawn from them.
  const resetAccount = () => {
    clearComposerBuffers()
    clearParsedMarkdown()
    clearMermaidDiagrams()
    queryClient.removeQueries({ queryKey: ['gitlab'] })
    // The timings name no account, but when and how much it was used goes with it.
    void clearTimings().catch(() => undefined)
  }
  return <QueryClientProvider client={queryClient}><TimingRecorder /><AutoUpdateSafetyProvider><ConnectionProvider onAccountReset={resetAccount}><SessionScopedWorkspace colorPreference={colorPreference} onColorPreferenceChange={onColorPreferenceChange} /></ConnectionProvider></AutoUpdateSafetyProvider></QueryClientProvider>
}

function SessionScopedWorkspace({ colorPreference, onColorPreferenceChange }: ColorPreferenceProps) {
  const { session, status } = useConnection()
  const queryClient = useQueryClient()
  const previousSessionId = useRef<string | null>(null)
  const sessionKey = session?.id ?? null
  useEffect(() => {
    const previous = previousSessionId.current
    if (previous && previous !== sessionKey) {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] === 'gitlab' && query.queryKey[1] === previous })
    }
    previousSessionId.current = sessionKey
    // Reachability belongs to one session's requests.
    resetGitLabConnectivity()
  }, [queryClient, sessionKey])
  return <SessionWorkspaceContents colorPreference={colorPreference} onColorPreferenceChange={onColorPreferenceChange} status={status} sessionKey={session ? `${session.instanceUrl}:${session.user.id}:${session.id}` : 'disconnected'} />
}

function SessionWorkspaceContents({ colorPreference, onColorPreferenceChange, sessionKey, status }: ColorPreferenceProps & { sessionKey: string; status: string }) {
  const { session } = useConnection()
  // Everything below renders again only for the setting it reads, not for every workspace write.
  const workspace = usePersonalWorkspace(session, (data) => String(data.settings.autoRefresh))
  // The updater stays mounted across authentication resets so its install guard
  // and result remain active for the lifetime of the app.
  return <div className={styles.app}>
    <WindowCloseProtection />
    {/* Unsent text and pending writes hold back app updates, not data refresh: typed text lives in its own buffers. */}
    <QueryRefreshPolicy value={workspace.settings.autoRefresh}>
      <WorkspaceMonitor key={sessionKey} />
      <ClientWorkspace colorPreference={colorPreference} onColorPreferenceChange={onColorPreferenceChange} sessionKey={sessionKey} status={status} />
    </QueryRefreshPolicy>
  </div>
}

function Places({ navCollapsed, openLastHub }: { navCollapsed: boolean; openLastHub: () => void }) {
  const { session } = useConnection()
  const t = useT()
  const projectsSelected = useIsSelected('projects')
  const mrsSelected = useIsSelected('mergeRequests')
  return (
    <NavList>
      <ClientNavItem collapsed={navCollapsed} disabled={!session} icon={<RateReviewOutlinedIcon />} label={t('app.nav.mergeRequests')} place="mergeRequests" onClick={openLastHub} selected={mrsSelected} title={t('app.nav.mergeRequests')} />
      <ClientNavItem collapsed={navCollapsed} disabled={!session} icon={<SourceOutlinedIcon />} label={t('app.nav.projects')} place="projects" onClick={() => navigate('projects')} selected={projectsSelected} title={t('app.nav.projects')} />
    </NavList>
  )
}

function AccountSettings({ navCollapsed }: { navCollapsed: boolean }) {
  const { session } = useConnection()
  const t = useT()
  const settingsSelected = useIsSelected('settings')
  return (
    <Tooltip side="right" content={navCollapsed ? session ? t('app.nav.settings.tooltip', { name: session.user.name, username: session.user.username }) : t('app.nav.settings.tooltipDisconnected') : ''}>
      <Surface renderAs={Pressable} divider="top" aria-current={settingsSelected ? 'page' : undefined} aria-label={session ? t('app.nav.settings.label', { username: session.user.username }) : t('app.nav.settings.labelDisconnected')} className={[navItem, styles.settings, navCollapsed ? styles.settingsCollapsed : styles.settingsExpanded].join(' ')} data-selected={settingsSelected ? 'true' : undefined} onClick={() => navigate('settings')}>
        <span className={session ? styles.account : `${styles.account} ${styles.iconOnly}`}>{session ? <GitLabUserAvatar sessionId={session.id} size={24} user={session.user} /> : <SettingsOutlinedIcon />}</span>
        {navCollapsed ? null : <Meta className={styles.accountName} tone="inherit" truncate>{session ? `@${session.user.username}` : t('app.nav.disconnected')}</Meta>}
        {navCollapsed || !session ? null : <SettingsOutlinedIcon />}
      </Surface>
    </Tooltip>
  )
}

function ClientWorkspace({ colorPreference, onColorPreferenceChange, sessionKey, status }: ColorPreferenceProps & { sessionKey: string; status: string }) {
  const { reauthRequired, session } = useConnection()
  const t = useT()
  // The screens read only the pinned and open tabs here.
  const workspace = useWorkspaceTabs(session)
  // An expired token keeps the screen where it was, so reconnecting returns to it.
  const awaitingReauth = !session && Boolean(reauthRequired)

  const start = useMemo(() => hubTabLocation(readHubTabOrder()[0], session?.user.id), [session?.user.id])
  const { hash: locationHash, location, recentMrId, restoring: waitingForSessionRestore } = useSessionLocation(status, !!session, awaitingReauth, start)
  const { route, params } = useMemo(() => destination(location), [location])
  const { sidebarIsCollapsed, isNarrowNav, sidebarWidth, setSidebarWidth, resizing, setResizing, toggleSidebar, expandSidebar } = useSidebar()
  const autoInstallAllowed = useAutoUpdateAllowed() && status !== 'checking'
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const closeShortcuts = () => setShortcutsOpen(false)
  const [openedMergeRequest, setOpenedMergeRequest] = useState<{ sessionKey: string; mergeRequest: MergeRequest } | null>(null)
  // The comment a link named in the MR it opened, until that MR has shown it.
  const noteFocus = useMemo(() => params.note ? { noteId: params.note } : null, [params.note])
  const clearNoteFocus = () => {
    if (locationHash !== currentHash()) return
    const next = { ...params }
    delete next.note
    navigateTo(locationFor(route, next), { replace: true })
  }
  const [openUrlDialog, setOpenUrlDialog] = useState(false)
  const [shownAttachment, setShownAttachment] = useState<AttachmentLink | null>(null)
  // The same MR keeps one object, so its kept screen is not rendered again for nothing.
  const selected = useMemo(() => parseSelection(params.mr), [params.mr])
  const listParams = useMemo(() => withoutSelection(params), [params])
  // The MR last opened from the list gets the focus back when the list shows again.
  const searchingAllMrs = route === 'mrs' && !listParams.projectName && personalQueueFor(listParams, session?.user.id) === null
  // An MR opens on the tab it last showed on this device, or without one, so its screen picks one (see MergeRequestRoute);
  // a notification about a comment opens it on the discussion.
  const select = useCallback((ref: MrRef | null, tab?: ReviewTab, note?: string) => {
    const current = destination(parseLocation(currentHash(), start))
    // From the settings an MR opens over the list the MR list starts with.
    const targetRoute = current.route === 'settings' ? start.route : current.route
    const base: Params = targetRoute === current.route ? withoutSelection(current.params) : { ...start.params }
    if (!ref) { navigate(targetRoute, base); return }
    const mr = `${ref.projectId}-${ref.iid}`
    const nextTab = tab
      ?? (current.params.mr === mr ? current.params.tab : undefined)
      ?? (session ? parseTab(lastMergeRequestScreen({ instanceUrl: session.instanceUrl, userId: session.user.id }, ref)) : undefined)
    navigateTo(locationFor(targetRoute, { ...base, mr, ...(nextTab && { tab: nextTab }), ...(note && { note }) }),
      note || current.params.mr === mr ? {} : { focus: { kind: 'heading' } })
  }, [session, start])

  const returnToList = () => back(params.mr ? { kind: 'row', id: params.mr } : undefined)
  useEffect(() => () => {
    clearGitLabMutationStates(session?.id)
  }, [session?.id])

  const lists = useWorkspaceLists()
  const workspaceRef = useRef<HTMLDivElement>(null)
  const focusSearch = () => focusSearchField(workspaceRef.current)
  const activate = () => {
    if (selected) return
    const intent = takeFocus(locationHash)
    if (intent?.kind === 'search') focusSearch()
    else if (intent?.kind === 'row') lists.navigation.focusRow(intent.id)
  }
  const searchAll = () => {
    if (searchingAllMrs && !selected) focusSearch()
    else if (searchingAllMrs) back({ kind: 'search' })
    else if (!selected && route === 'mrs' && !params.projectName) { navigate('mrs'); focusSearch() }
    else navigateTo(locationFor('mrs'), { focus: { kind: 'search' } })
  }
  const openProject = (nextProject: Project) => {
    navigate('overview', { projectId: nextProject.id, projectName: nextProject.name, projectUrl: nextProject.webUrl })
  }

  const openProjectId = (nextProjectId: string, name?: string) => {
    navigate('overview', { projectId: nextProjectId, projectName: name || translate('project.fallbackName', { id: nextProjectId }) })
  }

  // Each tab of an MR is a history entry, so Back returns to the previous tab.
  // The overview is named too: an MR without a tab opens on the one its screen picks.
  const changeMergeRequestTab = (tab: ReviewTab) => {
    const current = destination(parseLocation(currentHash(), start))
    navigate(current.route, { ...withoutSelection(current.params), mr: current.params.mr, tab })
  }

  const updateMergeRequestLocation = (nextParams: Params) => {
    const current = destination(parseLocation(currentHash(), start))
    const merged: Params = { ...nextParams }
    if (current.params.projectName && nextParams.projectId === current.params.projectId) merged.projectName = current.params.projectName
    if (current.params.mr) merged.mr = current.params.mr
    if (current.params.tab) merged.tab = current.params.tab
    if (current.route === 'user') {
      merged.username = current.params.username
      if (current.params.userTab) merged.userTab = current.params.userTab
    }
    navigateTo(locationFor(current.route === 'user' ? 'user' : 'mrs', merged), { replace: true })
  }

  // Opening an MR renders it in a transition, as every change of the location does.
  const openMergeRequest = (nextMergeRequest: MergeRequest) => startTransition(() => {
    setOpenedMergeRequest({ sessionKey, mergeRequest: nextMergeRequest })
    select({ iid: nextMergeRequest.iid, projectId: nextMergeRequest.projectId })
  })

  const openMergeRequestRef = (ref: MrRef | null, tab?: ReviewTab) => startTransition(() => {
    setOpenedMergeRequest(null)
    select(ref, tab)
  })
  // A link opens the MR on the tab its URL names, and at the comment its `#note_<id>` names.
  const openMergeRequestTarget = (ref: MrRef, target?: MergeRequestTarget) => {
    setOpenedMergeRequest(null)
    select(ref, target?.tab, target?.noteId)
  }
  const openGitLabPage = navigateTo
  // The update confirmation goes to the screen holding unsent work: the MR, or the settings for the access token.
  const openUnsent = (target: UnsentTarget) => { if (target.kind === 'settings') navigate('settings'); else openMergeRequestRef({ iid: target.iid, projectId: target.projectId }) }
  const openMarkdownLink = useOpenMarkdownLink(openMergeRequestTarget, (user) => navigate('user', { username: user.username }), openGitLabPage, setShownAttachment)
  useDeepLinks(openMarkdownLink, session?.instanceUrl)
  const previousUserTab = useRef<{ session: string; url: string } | null>(null)
  const changeUserTab = (tab: UserTab) => {
    const current = parseLocation(currentHash(), start)
    if (current.place.kind !== 'user' || current.place.tab === tab) return
    const previous = previousUserTab.current
    const target = previous?.session === sessionKey ? parseLocation(previous.url).place : null
    previousUserTab.current = { session: sessionKey, url: currentHash() }
    if (target?.kind === 'user' && target.username === current.place.username && target.tab === tab) navigateTo({ place: target })
    else navigate('user', { username: current.place.username, userTab: tab })
  }

  // The shown MR always has a sidebar tab, also when reached by Back or a link,
  // or when it is unpinned while shown.
  const selectedProjectId = selected?.projectId
  const selectedIid = selected?.iid
  const selectedPinned = workspace.pinned.some((item) => item.projectId === selectedProjectId && item.iid === selectedIid)
  const instanceUrl = session?.instanceUrl
  const userId = session?.user.id
  useEffect(() => {
    if (selectedProjectId && selectedIid && !selectedPinned && instanceUrl && userId) openWorkspaceTab({ instanceUrl, userId }, { iid: selectedIid, projectId: selectedProjectId })
  }, [instanceUrl, selectedIid, selectedPinned, selectedProjectId, userId])
  // Open tabs stay mounted with their data, so ones not shown for three days close, checked hourly.
  useEffect(() => {
    if (!instanceUrl || !userId) return
    const current = selectedProjectId && selectedIid ? { iid: selectedIid, projectId: selectedProjectId } : null
    const check = () => closeStaleTabs({ instanceUrl, userId }, current)
    check()
    const timer = globalThis.setInterval(check, 60 * 60_000)
    return () => globalThis.clearInterval(timer)
  }, [instanceUrl, selectedIid, selectedProjectId, userId])
  const openTabKeys = useMemo(() => workspace.open.map(mrRefKey), [workspace.open])
  // Short of memory, fewer screens stay mounted and fetched data nothing has shown since the reading
  // before is let go: Rust's disk cache brings it back when a screen reads it again. Waiting a reading
  // spares data a screen just left and is about to show again, and spreads the release out.
  const queryClient = useQueryClient()
  const unusedAtLastReading = useRef(new Set<string>())
  const constrainedAtLastReading = useRef(false)
  const releaseUnusedData = useCallback((constrained: boolean) => {
    // Parsed comments and drawn diagrams are let go once as a shortage begins, not at every reading while it lasts.
    if (constrained && !constrainedAtLastReading.current) {
      clearParsedMarkdown()
      clearMermaidDiagrams()
      clearDiffTokenCache()
    }
    constrainedAtLastReading.current = constrained
    const unusedBefore = unusedAtLastReading.current
    unusedAtLastReading.current = new Set()
    if (!constrained) return
    const cache = queryClient.getQueryCache()
    for (const query of cache.findAll({ queryKey: ['gitlab'], type: 'inactive' })) {
      if (unusedBefore.has(query.queryHash)) cache.remove(query)
      else unusedAtLastReading.current.add(query.queryHash)
    }
  }, [queryClient])
  const memoryConstrained = useMemoryPressureReading(releaseUnusedData)
  const selectedHasTab = selectedPinned || Boolean(selected && openTabKeys.includes(mrRefKey(selected)))

  const personal = personalQueueFor(listParams, session?.user.id)
  // The personal queues and search share one list screen; chips under its search field switch between them.
  const hubTab: MergeRequestHubTab | null = route === 'mrs' ? personal ?? (params.projectName ? null : 'search') : null
  // Until the MR list is shown, it starts where the reader's first former tab led.
  const lastHubLocation = useRef<{ route: Route; params: Params }>(hubTabLocation(readHubTabOrder()[0], session?.user.id))
  useEffect(() => {
    if (hubTab) lastHubLocation.current = { params: listParams, route }
  }, [hubTab, listParams, route])
  const mergeRequest = openedMergeRequest?.sessionKey === sessionKey ? openedMergeRequest.mergeRequest : null
  // Each list keeps its own mounted screen, so returning to it is immediate.
  const listScreenKey = screenKey(location.place)
  // Kept screens get the refresh policy inside their own content, so a hidden one does not render again when it changes.
  const refreshAllowed = useQueryRefreshAllowed()

  function openLastHub() {
    const last = lastHubLocation.current
    navigate(last.route, last.params)
  }
  // Opening by URL is a one-off action of the MR list, beside its title.
  const hubActions = hubTab ? <IconButton label={t('app.openUrl.label')} onClick={() => setOpenUrlDialog(true)} tooltip={t('app.openUrl.tooltip')}><LinkRoundedIcon /></IconButton> : undefined
  // A project's screen shows its name over tabs for its MRs, its history, its code and its branches.
  const projectTab = route === 'overview' || route === 'history' || route === 'branches' || route === 'code' ? route : route === 'mrs' && hubTab === null && params.projectId && params.projectName ? 'mrs' : null
  const projectBase = { projectId: params.projectId, projectName: params.projectName ?? t('project.fallbackName', { id: params.projectId ?? '' }), ...(params.projectUrl ? { projectUrl: params.projectUrl } : {}) }
  const projectNavigation = projectTab ? <PaneNavigation
    heading={<Tooltip content={params.projectName ?? ''}><PaneTitle as="div" className={styles.projectName} truncate>{params.projectName}</PaneTitle></Tooltip>}
    tabs={<LocationTabs label={t('project.tabs.label')} onValueChange={(value: 'overview' | 'mrs' | 'history' | 'branches' | 'code') => navigate(value, {
      projectId: params.projectId,
      projectName: params.projectName,
      ...(params.projectUrl ? { projectUrl: params.projectUrl } : {}),
      // History and code read the same branch, so moving between them keeps it.
      ...((value === 'history' || value === 'code') && (route === 'history' || route === 'code') && params.ref ? { ref: params.ref } : {}),
    })} value={projectTab} overflow="scroll">
      {/* Choosing MR again, e.g. after a branch's MRs, returns to all the project's MRs. */}
      <Tab label={t('project.tabs.overview')} value="overview" />
      <Tab label={t('project.tabs.mergeRequests')} onClick={() => { if (projectTab === 'mrs' && Object.keys(listParams).some((key) => key !== 'projectId' && key !== 'projectName')) navigate('mrs', { projectId: params.projectId, projectName: params.projectName }) }} value="mrs" />
      <Tab label={t('project.tabs.history')} value="history" />
      <Tab label={t('project.tabs.code')} value="code" />
      <Tab label={t('project.tabs.branches')} value="branches" />
    </LocationTabs>}
  /> : undefined
  const hubBackLabel = hubTabs.find((tab) => tab.value === hubTab)?.backLabel
  const backLabel = route === 'user' ? t('app.back.user', { username: params.username ?? '' }) : (route === 'overview' || route === 'history' || route === 'branches' || route === 'code') && params.projectName ? t('app.back.named', { name: params.projectName }) : hubBackLabel ? t(hubBackLabel) : route === 'mrs' && params.projectName ? t('app.back.named', { name: params.projectName }) : route === 'projects' ? t('app.back.projects') : t('app.back.list')

  // Places only; one-off actions such as opening a URL sit beside the search box.

  const list = <QueryRefreshPolicy value={refreshAllowed}>
                {route === 'projects' ? <ProjectView onOpenProject={openProject} onOpenProjectId={openProjectId} /> : null}
                {route === 'overview' && session ? <ProjectOverview instanceUrl={session.instanceUrl} key={params.projectId} navigation={projectNavigation} onOpenCommit={(sha) => navigate('history', { ...projectBase, sha })} onOpenMergeRequest={openMergeRequestRef} onShowHistory={() => navigate('history', projectBase)} onShowMergeRequests={() => navigate('mrs', projectBase)} projectId={params.projectId!} projectName={params.projectName ?? t('project.fallbackName', { id: params.projectId ?? '' })} projectUrl={params.projectUrl} sessionId={session.id} /> : null}
                {route === 'user' ? <UserView initialParams={listParams} onOpenMergeRequest={openMergeRequest} onOpenProject={openProject} onOpenProjectId={openProjectId} onSearchStateChange={updateMergeRequestLocation} onTabChange={changeUserTab} recentMrId={recentMrId} selected={selected} username={params.username!} /> : null}
                {route === 'mrs' ? <MergeRequestList actions={hubActions} params={listParams} navigation={projectNavigation} onOpenMergeRequest={openMergeRequest} onSearchStateChange={updateMergeRequestLocation} projectId={params.projectId!} projectName={params.projectName} recentMrId={recentMrId} selected={selected} /> : null}
                {route === 'history' ? <CommitHistory key={params.projectId} location={historyLocation(params)} navigation={projectNavigation} onNavigate={(next) => navigate('history', { ...projectBase, ...historyParams(next) })} onOpenMergeRequest={openMergeRequestRef} projectId={params.projectId!} projectName={projectBase.projectName} projectUrl={params.projectUrl} /> : null}
                {route === 'branches' ? <BranchList key={params.projectId} navigation={projectNavigation} onShowHistory={(ref) => navigate('history', { ...projectBase, ref })} onShowMergeRequests={(branch) => navigate('mrs', { projectId: params.projectId, projectName: params.projectName ?? t('project.fallbackName', { id: params.projectId ?? '' }), sourceBranch: branch, state: 'all' })} projectId={params.projectId!} projectName={params.projectName ?? t('project.fallbackName', { id: params.projectId ?? '' })} /> : null}
                {route === 'code' ? <Suspense fallback={<StatusText className={`${delayedReveal} ${styles.codeLoading}`} role="status">{t('app.loading')}</StatusText>}><CodeBrowser key={params.projectId} location={codeLocation(params)} navigation={projectNavigation} onNavigate={(next) => navigate('code', codeParams(params, next))} onShowHistory={(path) => navigate('history', { ...projectBase, ...historyParams({ path, ref: params.ref }) })} projectId={params.projectId!} projectUrl={params.projectUrl} projectName={params.projectName ?? t('project.fallbackName', { id: params.projectId ?? '' })} /></Suspense> : null}
  </QueryRefreshPolicy>
  return (
    <MemoryPressure value={memoryConstrained}>
    <MarkdownLinkProvider instanceUrl={session?.instanceUrl} open={openMarkdownLink}>
    <CommandRegistry scope={workspaceRef} workspace={{
      openUrl: session ? () => setOpenUrlDialog(true) : undefined,
      searchAll: session ? searchAll : undefined, help: () => setShortcutsOpen(true),
      filter: selected ? undefined : focusSearch, back: selected ? returnToList : undefined,
      lists: lists.navigation, detail: Boolean(selected),
    }}>
    <AppFrame ref={workspaceRef}
      sidebar={
        <PeekingNavigation collapsed={sidebarIsCollapsed} onPin={expandSidebar} overlays={isNarrowNav && !sidebarIsCollapsed} resizeHandle={sidebarIsCollapsed || isNarrowNav ? null : <ResizeHandle overlap defaultWidth={SIDEBAR_WIDTH.default} min={SIDEBAR_WIDTH.min} max={SIDEBAR_WIDTH.max} hint={t('app.sidebar.resizeHint')} label={t('app.sidebar.width')} onWidthChange={(next) => { setSidebarWidth(next) }} onResizingChange={setResizing} width={sidebarWidth} />} resizing={resizing} slotWidth={sidebarIsCollapsed || isNarrowNav ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth} width={sidebarWidth}>
        {({ collapsed: navCollapsed, foldForNotifications, stopPeek }) => <>
          {/* Beside the page's WindowTitleBar, the rest of the window's top edge to drag it by. */}
          <Row className={navCollapsed ? `${styles.navHeader} ${styles.navHeaderCollapsed}` : styles.navHeader} data-tauri-drag-region>
            <Tooltip side="right" content={sidebarIsCollapsed ? t('app.nav.expand') : t('app.nav.collapse')}>
              <IconButton
                label={sidebarIsCollapsed ? t('app.nav.expand') : t('app.nav.collapse')}
                onClick={() => { stopPeek(); toggleSidebar() }}
              >
                {sidebarIsCollapsed ? <MenuRoundedIcon /> : <MenuOpenRoundedIcon />}
              </IconButton>
            </Tooltip>
          </Row>
          {/* Only the tabs scroll, so the places above and the settings below stay in view. */}
          <nav aria-label={t('app.nav.label')} className={styles.nav}>
            <Places navCollapsed={navCollapsed} openLastHub={openLastHub} />
            <MergeRequestTabs collapsed={navCollapsed} onOpen={openMergeRequestRef} selected={selected} />
          </nav>
          {/* Notifications are not a place: they open over the page, from beside the settings. */}
          <NavList className={styles.notifications} data-no-peek><NotificationNavItem collapsed={navCollapsed} navigationWidth={sidebarIsCollapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth} onOpen={(ref, noteId) => openMergeRequestTarget(ref, { tab: 'discussion', ...(noteId ? { noteId } : {}) })} onOpenChange={foldForNotifications} /></NavList>
          <UpdateSidebarButton autoInstallAllowed={autoInstallAllowed} collapsed={navCollapsed} onOpenUnsent={openUnsent} />
          {/* The account and the settings are one entry: theme and connection both live in the settings. */}
          <AccountSettings navCollapsed={navCollapsed} />
        </>}
        </PeekingNavigation>
      }
      band={awaitingReauth ? <ReconnectNotice /> : null}
      status={
        <ConnectionStatusBar awaitingReauth={awaitingReauth} trailing={<>
          <UpdatePanel autoInstallAllowed={autoInstallAllowed} notificationOnly onOpenUnsent={openUnsent} />
          <AppVersionLabel />
        </>} />
      }
    >
          <KeyboardShortcutsDialog onClose={closeShortcuts} open={shortcutsOpen} />
          <OpenMergeRequestDialog open={openUrlDialog} onClose={() => setOpenUrlDialog(false)} onOpen={openMergeRequestTarget} onOpenPage={openGitLabPage} />
          <AttachmentPreviewDialog attachment={session ? shownAttachment : null} onClose={() => setShownAttachment(null)} />
          <div className={styles.panes} key={sessionKey}>
            {/* The same pane as the restored screen, so nothing moves when it arrives. */}
            {waitingForSessionRestore ? <section aria-label={t('app.pane.list')} className={styles.listPane}><Screen header={<TopBar />}><RestoreSessionPanel /></Screen></section> : null}
            {!waitingForSessionRestore && route === 'settings' ? (
              <Screen as="main" header={<TopBar><div className={styles.settingsHeader} data-tauri-drag-region><PaneTitle data-tauri-drag-region>{t('settings.title')}</PaneTitle></div></TopBar>}>
                <div className={styles.settingsPage}><SettingsPage autoInstallAllowed={autoInstallAllowed} colorPreference={colorPreference} onColorPreferenceChange={onColorPreferenceChange} onOpenUnsent={openUnsent} onShowShortcuts={() => setShortcutsOpen(true)} /></div>
              </Screen>
            ) : null}
            {!waitingForSessionRestore && route !== 'settings' && awaitingReauth ? <section aria-label={t('app.pane.list')} className={styles.listPane}>
              <Screen header={<TopBar />}><PaneEmpty description={t('app.reauth.description')} title={t('app.reauth.title')} /></Screen>
            </section> : null}
            {!waitingForSessionRestore && !awaitingReauth ? <ListRowsProvider value={lists.register}>
              <ScreenStack activeKey={route === 'settings' ? null : selected ? mrRefKey(selected) : listScreenKey}
                coveredKey={selected ? listScreenKey : null} covered={selected ? list : undefined}
                max={memoryConstrained ? 1 : 5} maxCovered={memoryConstrained ? 1 : 6}
                keep={memoryConstrained ? undefined : openTabKeys} onActivate={activate}
                listLabel={t('app.pane.list')} listClassName={styles.listScreen} className={styles.mrScreen} revealWhenReady>
              {/* An MR with a sidebar tab keeps its data while hidden, so switching back shows it at once. */}
              {selected ? <QueryRefreshPolicy value={refreshAllowed}><QueryRetention value={selectedHasTab && !memoryConstrained ? STALE_TAB_MS : undefined}>
                <MergeRequestRoute
                  initialMergeRequest={mergeRequest}
                  key={`${selected.projectId}:${selected.iid}`}
                  backLabel={backLabel}
                  focusNote={noteFocus}
                  onBack={returnToList}
                  onNoteFocused={clearNoteFocus}
                  onOpenProject={openProjectId}
                  onTabChange={changeMergeRequestTab}
                  selected={selected}
                  tab={parseTab(params.tab)}
                />
                </QueryRetention></QueryRefreshPolicy> : list}
              </ScreenStack>
            </ListRowsProvider> : null}
          </div>
    </AppFrame>
    </CommandRegistry>
    </MarkdownLinkProvider>
    </MemoryPressure>
  )
}
/** The footer's account line: silent while GitLab answers, amber when requests fail or the token expired, grey when not connected. */
function ConnectionStatusBar({ awaitingReauth, trailing }: { awaitingReauth: boolean; trailing: React.ReactNode }) {
  const { session } = useConnection()
  const t = useT()
  const connectivity = useGitLabConnectivity()
  const offline = useDeviceOffline()
  const warning = awaitingReauth || Boolean(session && connectivity.failing)
  const text = awaitingReauth
    ? t('app.status.reauth')
    : !session
      ? t('app.status.disconnected')
      : connectivity.failing
        ? offline
          ? t('app.status.offline', { instanceUrl: session.instanceUrl })
          : t(connectivity.showingCache ? 'app.status.unreachableCached' : 'app.status.unreachable', { instanceUrl: session.instanceUrl })
        : null
  return <StatusBar tone={warning ? 'warning' : session ? 'connected' : 'disconnected'} trailing={trailing}>
    {!isTauri() ? t('app.status.browserPreview', { status: text ?? t('app.status.connected', { instanceUrl: session?.instanceUrl ?? '', username: session?.user.username ?? '' }) }) : text}
  </StatusBar>
}

/** The version of the running desktop app; nothing in the browser preview, which has no native side. */
function AppVersionLabel() {
  const t = useT()
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    if (!isTauri()) return
    let active = true
    getRuntimeInfo().then((info) => { if (active) setVersion(info.appVersion) }).catch(() => undefined)
    return () => { active = false }
  }, [])
  if (!version) return null
  return <Meta aria-label={t('app.version', { version })} className={styles.noShrink} truncate>v{version}</Meta>
}

function ReconnectNotice() {
  const t = useT()
  const [open, setOpen] = useState(false)
  return <>
    <Banner action={<Button tone="neutral" onClick={() => setOpen(true)}>{t('app.reauth.reconnect')}</Button>} tone="warning" className={styles.noShrink}>
      {t('app.reauth.alert')}
    </Banner>
    <Dialog aria-labelledby="gitlab-connection-title" onOpenChange={setOpen} open={open}>
      <DialogBody><ConnectionView /></DialogBody>
    </Dialog>
  </>
}

function RestoreSessionPanel() {
  const t = useT()
  return <div aria-live="polite" role="status"><PaneEmpty title={t('app.restoring')} /></div>
}
/** The history's place, kept in the URL so Back returns to the list a commit was opened from. */
function historyLocation(params: Params): HistoryLocation {
  return { ...(params.ref ? { ref: params.ref } : {}), ...(params.path ? { path: params.path } : {}), ...(/^[0-9a-f]{40}([0-9a-f]{24})?$/u.test(params.sha ?? '') ? { sha: params.sha } : {}) }
}

function historyParams(next: HistoryLocation): Params {
  return { ...(next.ref ? { ref: next.ref } : {}), ...(next.path ? { path: next.path } : {}), ...(next.sha ? { sha: next.sha } : {}) }
}

/** The code browser's place, kept in the URL so Back returns to the folder a file was opened from. */
function codeLocation(params: Params): CodeLocation {
  const file = params.file && params.blob && /^[0-9a-f]{40}([0-9a-f]{24})?$/u.test(params.blob ?? '') ? { path: params.file, sha: params.blob } : undefined
  return { path: params.path ?? '', ...(params.ref ? { ref: params.ref } : {}), ...(file ? { file } : {}) }
}

function codeParams(params: Params, next: CodeLocation): Params {
  return {
    projectId: params.projectId,
    ...(params.projectName ? { projectName: params.projectName } : {}),
    ...(params.projectUrl ? { projectUrl: params.projectUrl } : {}),
    ...(next.ref ? { ref: next.ref } : {}),
    ...(next.path ? { path: next.path } : {}),
    ...(next.file ? { blob: next.file.sha, file: next.file.path } : {}),
  }
}

function navigate(route: Route, params: Params = {}) {
  return navigateTo(locationFor(route, params))
}
