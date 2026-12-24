import { LoadingSkeleton } from '../../components/LoadingPanel'
import { ReadView } from '../../components/ReadView'
import { parseTab } from '../../app/router/location'
import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import { Button } from '../../ui/Button'
import { lazy, memo, Suspense, useEffect, useState } from 'react'
import { PaneEmpty } from '../../components/Pane'
import { useT } from '../../i18n/useT'
import type { GitLabCommandError, MergeRequest } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import type { ReviewTab } from './MergeRequestDetail'
import { Screen, TopBar } from '../../app/shell/Screen'
import { hasViewedMergeRequest, lastMergeRequestScreen, rememberMergeRequestScreen, type MrRef } from '../shared/personalWorkspace'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { Row } from '../../ui/Row'

/** Memoized with stable props: showing a kept MR again only reconnects it instead of rendering the whole review again. */
export const MergeRequestRoute = memo(function MergeRequestRoute({ backLabel, focusNote, initialMergeRequest, onBack, onNoteFocused, onOpenProject, onTabChange, selected, tab }: { backLabel: string; focusNote: { noteId: string } | null; initialMergeRequest: MergeRequest | null; onBack: () => void; onNoteFocused: () => void; onOpenProject: (projectId: string, projectPath?: string) => void; onTabChange: (tab: ReviewTab) => void; selected: MrRef; tab: ReviewTab | undefined }) {
  const { session } = useConnection()
  const t = useT()
  // Without a tab in the location, an MR opens on the tab it last showed on this device, or else on the discussion.
  // The first time this device shows it, the discussion starts at its top, with the description; after that where the
  // reader has to go on. Decided once per screen, before showing it records the MR as viewed.
  const [opening] = useState<{ tab: ReviewTab; atDescription: boolean }>(() => {
    if (!session) return { atDescription: true, tab: 'discussion' }
    const scope = { instanceUrl: session.instanceUrl, userId: session.user.id }
    const last = lastMergeRequestScreen(scope, selected)
    return { atDescription: !tab && !focusNote && last === undefined && !hasViewedMergeRequest(scope, selected), tab: parseTab(last) ?? 'discussion' }
  })
  const shownTab = tab ?? opening.tab
  // A hidden kept MR runs no effects, so only the MR on screen records its tab.
  useEffect(() => {
    if (session) rememberMergeRequestScreen({ instanceUrl: session.instanceUrl, userId: session.user.id }, selected, shownTab)
  }, [selected, session, shownTab])
  const query = { iid: selected.iid, kind: 'mr' as const, projectId: selected.projectId }
  const lookup = useGitLabQuery(session?.id ?? null, query)
  const accessDenied = lookup.error?.code === 'AUTH_REQUIRED' || lookup.error?.code === 'FORBIDDEN' || lookup.error?.code === 'NOT_FOUND'
  const initialMatchesRoute = Boolean(initialMergeRequest && selected.projectId === initialMergeRequest.projectId && selected.iid === initialMergeRequest.iid)
  const mergeRequest = accessDenied ? null : lookup.data ?? (initialMatchesRoute ? initialMergeRequest : null)
  const projectPath = mergeRequest?.projectPath ?? undefined
  const openProject = () => onOpenProject(selected.projectId, projectPath)
  const skeleton = <LoadingSkeleton variant="header" readingSaved label={t('app.mergeRequest.loading')} />
  const failureScreen = () => {
    const failure = describeMergeRequestFailure(lookup.error, t)
    return <Screen header={<TopBar />}><PaneEmpty description={failure.description} title={failure.title}>
      <Row gap={8}>
        {failure.retry ? <Button onClick={lookup.refresh} variant="outline">{t('app.mergeRequest.retry')}</Button> : null}
        <Button onClick={onBack} icon={<ArrowBackRoundedIcon />}>{backLabel}</Button>
      </Row>
    </PaneEmpty></Screen>
  }
  return <ReadView state={{ ...lookup, data: mergeRequest }}
    failed={failureScreen} warning={() => null} loading={lookup.loading ? skeleton : failureScreen()}>
    {mergeRequest => <Suspense fallback={skeleton}><MemoizedMergeRequestDetail initialMergeRequest={mergeRequest} backLabel={backLabel} focusNote={focusNote} key={`${mergeRequest.projectId}:${mergeRequest.iid}`} onBack={onBack} onNoteFocused={onNoteFocused} onOpenProject={openProject} onTabChange={onTabChange} startAtDescription={opening.atDescription} tab={shownTab} /></Suspense>}
  </ReadView>
})

/** A refresh of the MR that returns the same data (as when a kept MR shows again) does not render the review again. */
const MemoizedMergeRequestDetail = memo(lazy(() => import('./MergeRequestDetail').then(({ MergeRequestDetail }) => ({ default: MergeRequestDetail }))))

/** Why an MR could not be shown, in the reader's terms; GitLab's own message is kept for anything else. */
function describeMergeRequestFailure(error: GitLabCommandError | null, t: ReturnType<typeof useT>): { title: string; description: string; retry: boolean } {
  switch (error?.code) {
    case 'AUTH_REQUIRED': return { description: t('app.mergeRequest.authRequired.description'), retry: false, title: t('app.mergeRequest.authRequired.title') }
    case 'FORBIDDEN': return { description: t('app.mergeRequest.forbidden.description'), retry: true, title: t('app.mergeRequest.forbidden.title') }
    case 'NOT_FOUND': return { description: t('app.mergeRequest.notFound.description'), retry: true, title: t('app.mergeRequest.notFound.title') }
    case 'NETWORK':
    case 'TIMEOUT': return { description: t('app.mergeRequest.network.description'), retry: true, title: t('app.mergeRequest.network.title') }
    case undefined: return { description: t('app.mergeRequest.missing.description'), retry: true, title: t('app.mergeRequest.missing.title') }
    default: return { description: error?.message ?? '', retry: true, title: t('app.mergeRequest.failed.title') }
  }
}
