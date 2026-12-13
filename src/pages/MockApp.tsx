import AddOutlinedIcon from '../ui/icons/AddOutlined'
import ArrowBackRoundedIcon from '../ui/icons/ArrowBackRounded'
import FavoriteBorderOutlinedIcon from '../ui/icons/FavoriteBorderOutlined'
import FavoriteOutlinedIcon from '../ui/icons/FavoriteOutlined'
import FilterAltOutlinedIcon from '../ui/icons/FilterAltOutlined'
import FolderOpenOutlinedIcon from '../ui/icons/FolderOpenOutlined'
import HistoryOutlinedIcon from '../ui/icons/HistoryOutlined'
import SearchOutlinedIcon from '../ui/icons/SearchOutlined'
import TextSnippetOutlinedIcon from '../ui/icons/TextSnippetOutlined'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import place from '../ui/place.module.css'
import { navItem } from '../ui/navItem'
import { Pressable } from '../ui/Pressable'
import { Tag } from '../ui/Tag'
import { IconButton } from '../ui/IconButton'
import { textClass } from '../ui/textClass'
import surfaces from './surfaces.module.css'
import styles from './MockApp.module.css'
import overview from './OverviewPage.module.css'
import { panelFrame } from '../ui/lines'
import { Tab, Tabs } from '../ui/Tabs'
import { Field, FieldLabel } from '../ui/Field'
import { Input } from '../ui/Input'
import { useMemo, useState } from 'react'

import { MockSidebar, type MockSection } from '../components/mock/MockSidebar'
import { MockMrList, type MrFilter } from '../components/mock/MockMrList'
import { MockProjectPage, type ProjectMrFilter } from '../components/mock/MockProjectPage'
import { MockReviewPane, type ReviewTab } from '../components/mock/MockReviewPane'
import { MockPatternCatalog } from '../components/mock/MockPatternCatalog'
import type { MockCommentOptions, MockCommentPosition, MockPendingComment, MockReviewActions } from '../mock/reviewTypes'
import {
  CURRENT_USER_HANDLE,
  appendImmediateComment,
  appendImmediateReply,
  canEditReviewNote,
  cloneDiscussions,
  clonePosition,
  createReviewId,
  getReviewDraftKey,
  publishPendingComments,
  removeDiscussionOrTombstone,
  removePendingReplies,
} from '../mock/reviewState'
import {
  filterMergeRequests,
  mockMergeRequests,
  mockProjects,
  type MockMergeRequest,
  type MockDiscussion,
} from '../mock/fixtures'

interface MockAppProps {
  mode: 'light' | 'dark'
  onModeChange: () => void
  onBackToFoundation: () => void
}

type HistoricalFilter = 'all' | 'open' | 'merged' | 'closed'

export function MockApp({ mode, onModeChange, onBackToFoundation }: MockAppProps) {
  const [section, setSection] = useState<MockSection>('review')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [pane, setPane] = useState<'list' | 'detail'>('list')
  const [selectedId, setSelectedId] = useState(mockMergeRequests[0].id)
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>()
  const [listQuery, setListQuery] = useState('')
  const [listFilter, setListFilter] = useState<MrFilter>('needs-review')
  const [activeTab, setActiveTab] = useState<ReviewTab>('discussion')
  const [selectedFile, setSelectedFile] = useState(mockMergeRequests[0].files[0].path)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [replyTarget, setReplyTarget] = useState<string>()
  const [commentPosition, setCommentPosition] = useState<MockCommentPosition>()
  const [publishedDiscussions, setPublishedDiscussions] = useState<Record<string, MockDiscussion[]>>(() => Object.fromEntries(mockMergeRequests.map((mergeRequest) => [mergeRequest.id, cloneDiscussions(mergeRequest.discussions)])))
  const [pendingReviews, setPendingReviews] = useState<Record<string, MockPendingComment[]>>({})
  const [approvedByMr, setApprovedByMr] = useState<Record<string, boolean>>({})
  const [notice, setNotice] = useState<string>()
  const [projectQuery, setProjectQuery] = useState('')
  const [favoriteOverrides, setFavoriteOverrides] = useState<Record<string, boolean>>({})
  const [historicalQuery, setHistoricalQuery] = useState('')
  const [historicalFilter, setHistoricalFilter] = useState<HistoricalFilter>('all')
  const [projectPageId, setProjectPageId] = useState<string>()
  const [projectMrQuery, setProjectMrQuery] = useState('')
  const [projectMrFilter, setProjectMrFilter] = useState<ProjectMrFilter>('all')

  const effectiveMergeRequests = useMemo(
    () => mockMergeRequests.map((mergeRequest) => {
      const discussions = cloneDiscussions(publishedDiscussions[mergeRequest.id] ?? mergeRequest.discussions)
      const approvalOverride = approvedByMr[mergeRequest.id]
      if (approvalOverride === undefined) return { ...mergeRequest, discussions }

      const wasApproved = mergeRequest.reviewState === 'approved'
      const approvalDelta = approvalOverride === wasApproved ? 0 : approvalOverride ? 1 : -1
      return {
        ...mergeRequest,
        discussions,
        approvals: Math.max(0, mergeRequest.approvals + approvalDelta),
        reviewState: approvalOverride
          ? 'approved' as const
          : mergeRequest.reviewState === 'approved'
            ? 'needs-review' as const
            : mergeRequest.reviewState,
      }
    }),
    [approvedByMr, publishedDiscussions],
  )
  const selectedMr = effectiveMergeRequests.find((mergeRequest) => mergeRequest.id === selectedId) ?? effectiveMergeRequests[0]
  const selectedMrWithLocal = selectedMr
  const reviewList = useMemo(
    () => filterMergeRequests(effectiveMergeRequests, listQuery, listFilter, selectedProjectId),
    [effectiveMergeRequests, listFilter, listQuery, selectedProjectId],
  )
  const historicalResults = useMemo(
    () => filterMergeRequests(effectiveMergeRequests, historicalQuery, historicalFilter),
    [effectiveMergeRequests, historicalFilter, historicalQuery],
  )
  const projectPage = projectPageId ? mockProjects.find((project) => project.id === projectPageId) : undefined
  const projectPageMergeRequests = projectPageId
    ? effectiveMergeRequests.filter((mergeRequest) => mergeRequest.projectId === projectPageId)
    : []
  const resolvedIds = selectedMrWithLocal.discussions
    .filter((discussion) => discussion.kind !== 'comment' && discussion.state === 'resolved')
    .map((discussion) => discussion.id)
  const approved = selectedMr.reviewState === 'approved'
  const draftKey = getReviewDraftKey(selectedMr.id, replyTarget, commentPosition)
  const draft = drafts[draftKey] ?? ''

  const handleSectionChange = (nextSection: MockSection) => {
    setSection(nextSection)
    if (nextSection === 'review' || nextSection === 'projects') {
      setSelectedProjectId(undefined)
      setProjectPageId(undefined)
      setPane('list')
    } else {
      setSelectedProjectId(undefined)
      setProjectPageId(undefined)
    }
    setNotice(undefined)
  }

  const selectMr = (id: string) => {
    const nextMr = mockMergeRequests.find((mergeRequest) => mergeRequest.id === id)
    if (!nextMr) return
    setSelectedId(id)
    setSelectedFile(nextMr.files[0]?.path ?? '')
    setActiveTab('discussion')
    setReplyTarget(undefined)
    setCommentPosition(undefined)
    setNotice(undefined)
    setPane('detail')
  }

  const toggleResolved = (discussionId: string) => {
    const discussion = selectedMrWithLocal.discussions.find((candidate) => candidate.id === discussionId)
    if (!discussion || discussion.kind === 'comment') return
    setPublishedDiscussions((current) => {
      const nextDiscussions = cloneDiscussions(current[selectedMr.id] ?? selectedMrWithLocal.discussions)
      const nextDiscussion = nextDiscussions.find((candidate) => candidate.id === discussionId)
      if (!nextDiscussion) return current
      nextDiscussion.state = nextDiscussion.state === 'resolved' ? 'open' : 'resolved'
      return { ...current, [selectedMr.id]: nextDiscussions }
    })
    setNotice('議論の状態をシミュレーションしました。')
  }

  const toggleApproved = () => {
    const next = !approved
    const fixtureMr = mockMergeRequests.find((mergeRequest) => mergeRequest.id === selectedMr.id)
    const initiallyApproved = fixtureMr?.reviewState === 'approved'
    setApprovedByMr((current) => {
      if (next === initiallyApproved) {
        const nextState = { ...current }
        delete nextState[selectedMr.id]
        return nextState
      }
      return { ...current, [selectedMr.id]: next }
    })
    setNotice(next ? '承認をシミュレーションしました。GitLabへは送信されません。' : '承認取消をシミュレーションしました。')
  }

  const updatePublishedDiscussions = (updater: (discussions: MockDiscussion[]) => MockDiscussion[]) => {
    setPublishedDiscussions((current) => ({
      ...current,
      [selectedMr.id]: updater(cloneDiscussions(current[selectedMr.id] ?? selectedMrWithLocal.discussions)),
    }))
  }

  const submitComment = (options: MockCommentOptions = { kind: 'comment' }) => {
    if (!draft.trim()) return
    const body = draft.trim()
    const wasReply = Boolean(replyTarget)
    updatePublishedDiscussions((discussions) => {
      if (replyTarget) {
        appendImmediateReply(discussions, replyTarget, body, options.kind === 'thread' ? options.resolution : undefined)
      } else {
        appendImmediateComment(discussions, body, {
          kind: commentPosition ? 'thread' : options.kind,
          resolution: commentPosition ? options.resolution : undefined,
        }, clonePosition(commentPosition))
      }
      return discussions
    })
    setDrafts((current) => ({ ...current, [draftKey]: '' }))
    setReplyTarget(undefined)
    setCommentPosition(undefined)
    setNotice(`${wasReply ? '返信' : 'コメント'}をローカルに追加しました。GitLabへは送信されません。`)
  }

  const addToReview = (options: MockCommentOptions = { kind: 'thread' }) => {
    if (!draft.trim()) return
    const body = draft.trim()
    const targetDiscussion = replyTarget ? selectedMrWithLocal.discussions.find((discussion) => discussion.id === replyTarget) : undefined
    const kind = replyTarget || commentPosition ? 'thread' : options.kind
    const pending: MockPendingComment = {
      id: createReviewId('pending'),
      body,
      kind,
      position: replyTarget ? undefined : clonePosition(commentPosition),
      replyTo: replyTarget,
      replyAuthor: targetDiscussion?.author.name,
      resolution: kind === 'thread' ? options.resolution : undefined,
    }
    setPendingReviews((current) => ({ ...current, [selectedMr.id]: [...(current[selectedMr.id] ?? []), pending] }))
    setDrafts((current) => ({ ...current, [draftKey]: '' }))
    setNotice('レビューに追加しました。公開するまでMRには反映されません。')
  }

  const startLineComment = (position: MockCommentPosition) => {
    setCommentPosition(clonePosition(position))
    setReplyTarget(undefined)
    setActiveTab('discussion')
    setNotice(position.line === undefined
      ? `${position.path}へのファイルコメント位置を選択しました。`
      : `${position.path}:${position.line}へのコメント位置を選択しました。`)
  }

  const editNote = (discussionId: string, body: string, replyId?: string) => {
    if (!body.trim()) return
    updatePublishedDiscussions((discussions) => {
      const discussion = discussions.find((candidate) => candidate.id === discussionId)
      if (!discussion) return discussions
      if (replyId) {
        const reply = discussion.replies.find((candidate) => candidate.id === replyId)
        if (!reply || !canEditReviewNote(reply, body)) return discussions
        reply.body = body.trim()
        reply.edited = true
      } else {
        if (discussion.deleted || !canEditReviewNote(discussion, body)) return discussions
        discussion.body = body.trim()
        discussion.edited = true
      }
      return discussions
    })
  }

  const deleteNote = (discussionId: string, replyId?: string) => {
    const currentDiscussion = selectedMrWithLocal.discussions.find((discussion) => discussion.id === discussionId)
    const canDeleteRoot = !replyId && Boolean(currentDiscussion && !currentDiscussion.deleted && currentDiscussion.author.handle === CURRENT_USER_HANDLE)
    if (canDeleteRoot) {
      const hadPendingReplies = (pendingReviews[selectedMr.id] ?? []).some((item) => item.replyTo === discussionId)
      setPendingReviews((current) => ({
        ...current,
        [selectedMr.id]: removePendingReplies(current[selectedMr.id] ?? [], discussionId),
      }))
      if (replyTarget === discussionId) {
        setReplyTarget(undefined)
        setCommentPosition(undefined)
      }
      setNotice(hadPendingReplies ? 'コメントを削除し、未公開の返信も破棄しました。' : 'コメントを削除しました。')
    }
    updatePublishedDiscussions((discussions) => {
      const discussion = discussions.find((candidate) => candidate.id === discussionId)
      if (!discussion) return discussions
      if (replyId) {
        const reply = discussion.replies.find((candidate) => candidate.id === replyId)
        if (!reply || reply.author.handle !== CURRENT_USER_HANDLE) return discussions
        discussion.replies = discussion.replies.filter((candidate) => candidate.id !== replyId)
        return discussions
      }
      if (discussion.author.handle !== CURRENT_USER_HANDLE || discussion.deleted) return discussions
      return removeDiscussionOrTombstone(discussions, discussionId)
    })
  }

  const editPending = (id: string, body: string) => {
    if (!body.trim()) return
    setPendingReviews((current) => ({
      ...current,
      [selectedMr.id]: (current[selectedMr.id] ?? []).map((item) => item.id === id ? { ...item, body: body.trim() } : item),
    }))
  }

  const deletePending = (id: string) => {
    setPendingReviews((current) => {
      const pending = current[selectedMr.id] ?? []
      const target = pending.find((item) => item.id === id)
      const next = target?.replyTo ? pending.filter((item) => item.id !== id) : removePendingReplies(pending.filter((item) => item.id !== id), id)
      return { ...current, [selectedMr.id]: next }
    })
  }

  const discardReview = () => {
    setPendingReviews((current) => ({ ...current, [selectedMr.id]: [] }))
    setNotice('保留中のレビューを破棄しました。')
  }

  const publishReview = (summary: string, approve: boolean) => {
    const pending = pendingReviews[selectedMr.id] ?? []
    updatePublishedDiscussions((discussions) => publishPendingComments(discussions, pending, summary))
    setPendingReviews((current) => ({ ...current, [selectedMr.id]: [] }))
    if (approve && !approved) {
      setApprovedByMr((current) => ({ ...current, [selectedMr.id]: true }))
    }
    setNotice('レビューを公開しました。GitLabへは送信されません。')
  }

  const reviewActions: MockReviewActions = {
    pending: pendingReviews[selectedMr.id] ?? [],
    position: commentPosition,
    onStartLineComment: startLineComment,
    onCancelPosition: () => setCommentPosition(undefined),
    onAddToReview: addToReview,
    onEditNote: editNote,
    onDeleteNote: deleteNote,
    onEditPending: editPending,
    onDeletePending: deletePending,
    onDiscardReview: discardReview,
    onPublishReview: publishReview,
  }

  const saveDraft = () => {
    setNotice('下書きをメモリ内に保存しました。アプリを閉じると消えます。')
  }

  const openProject = (projectId: string) => {
    setReplyTarget(undefined)
    setCommentPosition(undefined)
    setSelectedProjectId(undefined)
    setProjectPageId(projectId)
    setProjectMrQuery('')
    setProjectMrFilter('all')
    setSection('projects')
    setPane('list')
    setNotice(undefined)
  }

  const openMrFromProject = (id: string) => {
    const nextMr = effectiveMergeRequests.find((mergeRequest) => mergeRequest.id === id)
    if (!nextMr) return
    setSelectedProjectId(nextMr.projectId)
    setListQuery('')
    setListFilter('all')
    setSection('review')
    selectMr(id)
  }

  const returnToProject = (projectId: string) => {
    if (!mockProjects.some((project) => project.id === projectId)) return
    setSelectedProjectId(undefined)
    setProjectPageId(projectId)
    setSection('projects')
    setPane('list')
    setReplyTarget(undefined)
    setCommentPosition(undefined)
    setNotice(undefined)
  }

  const openMrFromSearch = (id: string) => {
    setSelectedProjectId(undefined)
    setProjectPageId(undefined)
    setListQuery('')
    setListFilter('all')
    setSection('review')
    selectMr(id)
  }

  const toggleFavorite = (projectId: string) => {
    const project = mockProjects.find((candidate) => candidate.id === projectId)
    if (!project) return
    setFavoriteOverrides((current) => ({ ...current, [projectId]: !(current[projectId] ?? project.favorite) }))
  }

  return (
    <div className={styles.app}>
      <MockSidebar collapsed={sidebarCollapsed} mode={mode} onBackToFoundation={onBackToFoundation} onModeChange={onModeChange} onSectionChange={handleSectionChange} onToggleCollapsed={() => setSidebarCollapsed((current) => !current)} section={section} />
      <div className={styles.column}>
        <div className={`${styles.column} ${styles.fill}`}>
          {section === 'review' ? (
          <div className={`${styles.column} ${styles.fill}`}>
            {selectedProjectId ? <ProjectScopeBar onBack={() => returnToProject(selectedProjectId)} project={mockProjects.find((candidate) => candidate.id === selectedProjectId)} /> : null}
            <div className={styles.split}>
            <div className={`${styles.listColumn} ${selectedProjectId ? styles.scoped : ''} ${pane === 'list' ? '' : styles.narrowHidden}`}>
              <MockMrList
                allMergeRequests={selectedProjectId ? effectiveMergeRequests.filter((mergeRequest) => mergeRequest.projectId === selectedProjectId) : effectiveMergeRequests}
                filter={listFilter}
                mergeRequests={reviewList}
                onFilterChange={(nextFilter) => { setListFilter(nextFilter); setPane('list') }}
                onQueryChange={(query) => { setListQuery(query); setPane('list') }}
                onSelect={selectMr}
                query={listQuery}
                selectedId={selectedId}
              />
            </div>
            <div className={`${styles.detailColumn} ${pane === 'detail' ? '' : styles.narrowHidden}`}>
              <MockReviewPane
                key={selectedMr.id}
                activeTab={activeTab}
                approved={approved}
                draft={draft}
                mergeRequest={selectedMrWithLocal}
                onApproveToggle={toggleApproved}
                onBackToList={() => setPane('list')}
                onCancelReply={() => setReplyTarget(undefined)}
                onChangeDraft={(value) => setDrafts((current) => ({ ...current, [draftKey]: value }))}
                onOpenDiscussion={() => setActiveTab('discussion')}
                onOpenProject={() => openProject(selectedMr.projectId)}
                onReply={(discussionId) => {
                  setReplyTarget(discussionId)
                  setCommentPosition(undefined)
                  setActiveTab('discussion')
                }}
                onSaveDraft={saveDraft}
                onSelectFile={setSelectedFile}
                onSelectTab={setActiveTab}
                onSubmitComment={submitComment}
                onToggleResolved={toggleResolved}
                reviewActions={reviewActions}
                composerKey={draftKey}
                replyTarget={replyTarget ? selectedMrWithLocal.discussions.find((discussion) => discussion.id === replyTarget)?.author.name : undefined}
                replyTargetId={replyTarget}
                resolvedIds={resolvedIds}
                selectedFile={selectedFile}
              />
              {notice ? <div className={styles.notice}><Alert banner onClose={() => setNotice(undefined)} tone="info" onClick={() => setNotice(undefined)}>{notice}</Alert></div> : null}
            </div>
            </div>
          </div>
          ) : null}
          {section === 'projects' && projectPage ? (
          <MockProjectPage
            favorite={favoriteOverrides[projectPage.id] ?? projectPage.favorite}
            filter={projectMrFilter}
            mergeRequests={projectPageMergeRequests}
            onBackToProjects={() => { setProjectPageId(undefined); setProjectMrQuery(''); setProjectMrFilter('all') }}
            onFilterChange={setProjectMrFilter}
            onOpenMr={openMrFromProject}
            onQueryChange={setProjectMrQuery}
            onToggleFavorite={() => toggleFavorite(projectPage.id)}
            project={projectPage}
            query={projectMrQuery}
          />
          ) : null}
          {section === 'projects' && !projectPage ? <ProjectsView favoriteOverrides={favoriteOverrides} onOpenProject={openProject} onToggleFavorite={toggleFavorite} projectQuery={projectQuery} setProjectQuery={setProjectQuery} /> : null}
          {section === 'search' ? <HistoricalSearchView historicalFilter={historicalFilter} historicalQuery={historicalQuery} onFilterChange={setHistoricalFilter} onOpenMr={openMrFromSearch} onQueryChange={setHistoricalQuery} results={historicalResults} /> : null}
          {section === 'catalog' ? <MockCatalogView onBackToReview={() => handleSectionChange('review')} /> : null}
        </div>
        <footer aria-label="接続ステータス" className={styles.footer}>
          <p className={`${textClass('lead', { tone: 'muted', truncate: true })} ${styles.footerText}`}>UIモック · サンプルデータ / 未接続</p>
        </footer>
      </div>
    </div>
  )
}

/** A view's heading: the eyebrow, the heading and the lead, in the mock screens' own type. */
function ViewHeading({ eyebrow, lead, title }: { eyebrow: string; lead: string; title: string }) {
  return (
    <div>
      <p className={`${textClass('lead', { tone: 'primary' })} ${styles.eyebrow}`}>{eyebrow}</p>
      <h1 className={`${textClass('lead')} ${styles.title}`}>{title}</h1>
      <p className={`${textClass('lead', { tone: 'muted' })} ${styles.bodySize} ${styles.below4}`}>{lead}</p>
    </div>
  )
}

function ProjectScopeBar({ onBack, project }: { onBack: () => void; project?: (typeof mockProjects)[number] }) {
  if (!project) return null
  return (
    <div className={styles.scopeBar}>
      <Button aria-label={`${project.name} に戻る`} className={place.noShrink} compact icon={<ArrowBackRoundedIcon />} onClick={onBack}>
        {project.name} に戻る
      </Button>
      <p className={`${textClass('lead', { tone: 'muted', truncate: true })} ${styles.metaSize} ${styles.scopePath}`}>
        · {project.path}
      </p>
    </div>
  )
}

function ProjectsView({ favoriteOverrides, onOpenProject, onToggleFavorite, projectQuery, setProjectQuery }: { favoriteOverrides: Record<string, boolean>; onOpenProject: (projectId: string) => void; onToggleFavorite: (projectId: string) => void; projectQuery: string; setProjectQuery: (query: string) => void }) {
  const projects = mockProjects.filter((project) => `${project.name} ${project.path} ${project.description}`.toLocaleLowerCase('ja-JP').includes(projectQuery.toLocaleLowerCase('ja-JP')))
  return (
    <main className={styles.view}>
      <div className={`${styles.viewColumn} ${styles.projects}`}>
        <div className={styles.viewHeader}>
          <ViewHeading eyebrow="Projects" lead="お気に入りと最近の活動から、レビュー対象を切り替えます。" title="プロジェクトを選ぶ" />
          <Input onChange={(event) => setProjectQuery(event.target.value)} placeholder="プロジェクトを検索" value={projectQuery} aria-label="プロジェクトを検索" leading={<SearchOutlinedIcon className={styles.projectSearchIcon} />} />
        </div>
        <div className={styles.inlineRow}>
          <Tag label={`${projects.length} projects`} />
          <p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize}`}>保存済みの表示例 · 実通信なし</p>
        </div>
        <div className={styles.cards}>
          {projects.map((project) => {
            const favorite = favoriteOverrides[project.id] ?? project.favorite
            const openMrCount = mockMergeRequests.filter((mergeRequest) => mergeRequest.projectId === project.id && mergeRequest.state === 'open').length
            return (
              <article className={`${surfaces.card} ${panelFrame()}`} key={project.id}>
                <Pressable className={overview.open} onClick={() => onOpenProject(project.id)}>
                  <div className={surfaces.content}>
                    <div className={styles.projectBody}>
                      <div className={styles.projectTop}>
                        <div className={styles.avatar}>{project.name.slice(0, 1)}</div>
                        <div className={styles.projectName}>
                          <p className={`${textClass('lead')} ${styles.name}`}>{project.name}</p>
                          <p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize} ${styles.below2}`}>{project.path}</p>
                        </div>
                      </div>
                      <p className={`${textClass('lead', { tone: 'muted' })} ${styles.bodySize} ${styles.description}`}>{project.description}</p>
                      <div className={styles.inlineRow}>
                        <Tag label={`${openMrCount}件のオープンMR`} tone="primary" />
                        <p className={`${textClass('lead', { tone: 'disabled' })} ${styles.metaSize}`}>{project.activity}</p>
                        <div className={styles.spacer} />
                        <p className={`${textClass('lead', { tone: 'primary' })} ${styles.metaSize} ${styles.bold}`}>プロジェクトを開く →</p>
                      </div>
                    </div>
                  </div>
                </Pressable>
                <div className={styles.favorite}><IconButton label={favorite ? `${project.name}をお気に入りから外す` : `${project.name}をお気に入りに追加`} onClick={() => onToggleFavorite(project.id)} tooltip={favorite ? 'お気に入りを外す' : 'お気に入りに追加'}>
                    {favorite ? <FavoriteOutlinedIcon className={styles.favoriteIcon} color="warning" /> : <FavoriteBorderOutlinedIcon className={styles.favoriteIcon} />}
                  </IconButton></div>
              </article>
            )
          })}
        </div>
      </div>
    </main>
  )
}

function HistoricalSearchView({ historicalFilter, historicalQuery, onFilterChange, onOpenMr, onQueryChange, results }: { historicalFilter: HistoricalFilter; historicalQuery: string; onFilterChange: (filter: HistoricalFilter) => void; onOpenMr: (id: string) => void; onQueryChange: (query: string) => void; results: MockMergeRequest[] }) {
  const tabs: Array<{ key: HistoricalFilter; label: string }> = [
    { key: 'all', label: 'すべて' },
    { key: 'open', label: 'Open' },
    { key: 'merged', label: 'Merged' },
    { key: 'closed', label: 'Closed' },
  ]
  return (
    <main className={styles.view}>
      <div className={`${styles.viewColumn} ${styles.history}`}>
        <ViewHeading eyebrow="History" lead="タイトルと説明だけを検索対象にした、読み返しやすい履歴ビューです。" title="過去のMRを検索" />
        <div className={`${surfaces.panel} ${panelFrame()} ${styles.pad12}`}>
          <div className={styles.searchBox}>
            <Input fill onChange={(event) => onQueryChange(event.target.value)} placeholder="例: キャッシュ、接続、検索…" value={historicalQuery} aria-label="過去のMRをタイトル・説明で検索" leading={<SearchOutlinedIcon className={styles.historySearchIcon} />} />
            <div className={styles.between}>
              <Tabs label="過去MRの状態" onValueChange={(value: HistoricalFilter) => onFilterChange(value)} value={historicalFilter}>
                {tabs.map(({ key, label }) => <Tab key={key} label={label} value={key} />)}
              </Tabs>
              <p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize}`}>{results.length}件 · 保存済みの表示例</p>
            </div>
          </div>
        </div>
        <div className={styles.results}>
          {results.map((mergeRequest) => (
            <Pressable className={`${navItem} ${styles.result}`} key={mergeRequest.id} onClick={() => onOpenMr(mergeRequest.id)}>
              <div className={styles.resultText}>
                <span className={`${textClass('lead')} ${styles.block}`}><div className={styles.inlineRow}><p className={`${textClass('lead')} ${styles.bodySize} ${styles.bold}`}>{mergeRequest.title}</p><Tag label={mergeRequest.state} /></div></span>
                <p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize} ${styles.resultDescription}`}>{mergeRequest.projectPath} · !{mergeRequest.iid} · {mergeRequest.description}</p>
              </div>
              <div className={styles.resultCounts}><TextSnippetOutlinedIcon className={styles.countIcon} /><p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize}`}>{mergeRequest.files.length}</p><HistoryOutlinedIcon className={styles.countIcon} /><p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize}`}>{mergeRequest.updatedAt}</p></div>
            </Pressable>
          ))}
          {results.length === 0 ? <div className={`${surfaces.panel} ${panelFrame()} ${styles.noResults}`}><FilterAltOutlinedIcon className={styles.noResultsIcon} /><p className={`${textClass('lead')} ${styles.bodySize} ${styles.bold} ${styles.below8}`}>検索結果がありません</p><p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize} ${styles.below4}`}>タイトル・説明・状態を変えて試してください。</p></div> : null}
        </div>
      </div>
    </main>
  )
}

function MockCatalogView({ onBackToReview }: { onBackToReview: () => void }) {
  return (
    <main className={styles.view}>
      <div className={`${styles.viewColumn} ${styles.catalog}`}>
        <div className={styles.catalogHeader}>
          <ViewHeading eyebrow="Reference" lead="モックで使う状態と密度を揃えるための、共有パターンの確認画面です。" title="レビューUIカタログ" />
          <Button onClick={onBackToReview} kind="secondary" compact icon={<ArrowBackRoundedIcon />}>レビューに戻る</Button>
        </div>
        <div className={styles.cards}>
          <div className={`${surfaces.panel} ${panelFrame()} ${styles.pad14}`}>
            <p className={`${textClass('lead')} ${styles.bodySize} ${styles.bold}`}>状態ラベル</p>
            <p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize} ${styles.belowHint}`}>一覧と詳細で同じ意味を使います。</p>
            <div className={styles.tags}>
              <Tag tone="warning" label="要レビュー" /><Tag tone="error" label="要修正" /><Tag tone="success" label="承認済み" /><Tag tone="info" label="Merged" />
            </div>
          </div>
          <div className={`${surfaces.panel} ${panelFrame()} ${styles.pad14}`}>
            <p className={`${textClass('lead')} ${styles.bodySize} ${styles.bold}`}>フィードバック</p>
            <div className={styles.samples}>
              <Alert tone="info">保存済みの表示例を先に表示しています。</Alert>
              <Alert tone="success">シミュレーション操作が完了しました。</Alert>
            </div>
          </div>
          <div className={`${surfaces.panel} ${panelFrame()} ${styles.pad14}`}>
            <p className={`${textClass('lead')} ${styles.bodySize} ${styles.bold}`}>入力の状態</p>
            <div className={styles.samples}>
              <Field><FieldLabel>未接続</FieldLabel><Input disabled placeholder="GitLab接続後に利用" /></Field>
              <Button disabled icon={<AddOutlinedIcon />} kind="primary">コメントを投稿</Button>
            </div>
          </div>
          <div className={`${surfaces.panel} ${panelFrame()} ${styles.pad14}`}>
            <p className={`${textClass('lead')} ${styles.bodySize} ${styles.bold}`}>空状態</p>
            <div className={styles.empty}>
              <FolderOpenOutlinedIcon className={styles.emptyStateIcon} />
              <p className={`${textClass('lead')} ${styles.bodySize} ${styles.bold} ${styles.below4}`}>表示する議論がありません</p>
              <p className={`${textClass('lead', { tone: 'muted' })} ${styles.metaSize} ${styles.belowHint}`}>最初のコメントを下書きできます。</p>
            </div>
          </div>
        </div>
        <MockPatternCatalog />
      </div>
    </main>
  )
}
