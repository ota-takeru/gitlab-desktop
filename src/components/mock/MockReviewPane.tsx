import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import AccountTreeOutlinedIcon from '../../ui/icons/AccountTreeOutlined'
import CheckCircleOutlineOutlinedIcon from '../../ui/icons/CheckCircleOutlineOutlined'
import CodeOutlinedIcon from '../../ui/icons/CodeOutlined'
import ForumOutlinedIcon from '../../ui/icons/ForumOutlined'
import ThumbUpAltOutlinedIcon from '../../ui/icons/ThumbUpAltOutlined'
import VerifiedOutlinedIcon from '../../ui/icons/VerifiedOutlined'
import { Button } from '../../ui/Button'
import styles from './MockReviewPane.module.css'
import { Tag, type TagTone } from '../../ui/Tag'
import { Tab, Tabs } from '../../ui/Tabs'
import { useState } from 'react'
import { getDiscussionCount, type MockMergeRequest } from '../../mock/fixtures'
import { getMockCommitsForMergeRequest } from '../../mock/commits'
import type { MockCommentOptions, MockReviewActions } from '../../mock/reviewTypes'
import { MockDiffView, type MockDiffDisplayMode } from './MockDiffView'
import { MockDiscussionList } from './MockDiscussionList'
import { MockCommitTimeline, type MockCommitTimelineValue } from './MockCommitTimeline'
import { MockPendingReview } from './MockPendingReview'
import { MockReviewComposer } from './MockReviewComposer'
import { MockCollapse } from './MockCollapse'
import { panelFrame } from '../../ui/lines'

export type ReviewTab = 'overview' | 'changes' | 'discussion'

interface MockReviewPaneProps {
  activeTab: ReviewTab
  approved: boolean
  draft: string
  mergeRequest: MockMergeRequest
  replyTarget?: string
  resolvedIds: string[]
  selectedFile: string
  onApproveToggle: () => void
  onBackToList: () => void
  onCancelReply: () => void
  onChangeDraft: (value: string) => void
  onOpenDiscussion: () => void
  onOpenProject?: () => void
  onReply: (discussionId: string) => void
  onSaveDraft: () => void
  onSelectFile: (path: string) => void
  onSelectTab: (tab: ReviewTab) => void
  onSubmitComment: (options?: MockCommentOptions) => void
  onToggleResolved: (discussionId: string) => void
  reviewActions?: MockReviewActions
  replyTargetId?: string
  composerKey?: string
}

function stateLabel(mergeRequest: MockMergeRequest) {
  if (mergeRequest.state === 'merged') return 'Merged'
  if (mergeRequest.state === 'closed') return 'Closed'
  if (mergeRequest.reviewState === 'approved') return '承認済み'
  if (mergeRequest.reviewState === 'changes-requested') return '要修正'
  return '要レビュー'
}

function stateTone(mergeRequest: MockMergeRequest): TagTone {
  if (mergeRequest.state === 'merged') return 'info'
  if (mergeRequest.state === 'closed') return 'neutral'
  if (mergeRequest.reviewState === 'approved') return 'success'
  if (mergeRequest.reviewState === 'changes-requested') return 'error'
  return 'warning'
}

export function MockReviewPane({
  activeTab,
  approved,
  draft,
  mergeRequest,
  replyTarget,
  resolvedIds,
  selectedFile,
  onApproveToggle,
  onBackToList,
  onCancelReply,
  onChangeDraft,
  onOpenDiscussion,
  onOpenProject,
  onReply,
  onSaveDraft,
  onSelectFile,
  onSelectTab,
  onSubmitComment,
  onToggleResolved,
  reviewActions,
  replyTargetId,
  composerKey,
}: MockReviewPaneProps) {
  const discussionCount = getDiscussionCount(mergeRequest)
  const commits = getMockCommitsForMergeRequest(mergeRequest.id)
  const [timelineValue, setTimelineValue] = useState<MockCommitTimelineValue>('overall')
  const [displayMode, setDisplayMode] = useState<MockDiffDisplayMode>('diff')
  const [showMetadata, setShowMetadata] = useState(false)
  const selectedCommit = commits.find((commit) => commit.id === timelineValue)
  const reviewScope = timelineValue === 'overall' ? 'overall' : 'commit'
  const scopedFiles = reviewScope === 'overall' ? mergeRequest.files : selectedCommit?.files ?? []
  const diffKey = `${mergeRequest.id}:${timelineValue}`
  const contentVersionLabel = reviewScope === 'overall' ? commits.at(-1)?.sha ?? 'MRの最新状態' : selectedCommit?.sha ?? 'MRの最新状態'

  const handleTimelineChange = (nextValue: MockCommitTimelineValue) => {
    setTimelineValue(nextValue)
    const nextCommit = commits.find((commit) => commit.id === nextValue)
    const nextFiles = nextValue === 'overall' ? mergeRequest.files : nextCommit?.files ?? []
    onSelectFile(nextFiles[0]?.path ?? '')
  }
  return (
    <section className={styles.box1} aria-label={`MR !${mergeRequest.iid} 詳細`}>
      <div className={styles.box2}>
        <div className={styles.stack1}>
          <Button aria-label="MR一覧へ戻る" className={styles.narrowOnly} compact icon={<ArrowBackRoundedIcon />} onClick={onBackToList}>
            一覧
          </Button>
          {onOpenProject ? (
            <Button aria-label="このプロジェクトを開く" kind="quiet" onClick={onOpenProject}>
              {mergeRequest.projectPath}
            </Button>
          ) : (
            <p className={styles.text1}>{mergeRequest.projectPath}</p>
          )}
          <p className={styles.text2}>·</p>
          <p className={styles.text1}>!{mergeRequest.iid}</p>
          <Tag label={stateLabel(mergeRequest)} tone={stateTone(mergeRequest)} />
          <div className={styles.box3} />
          <p className={styles.text1}>{mergeRequest.updatedAt}</p>
        </div>
        <h1 className={styles.text3}>
          {mergeRequest.title}
        </h1>
        <div className={styles.stack2}>
          <div className={styles.avatar1}>{mergeRequest.author.initials}</div>
          <p className={styles.text4}>{mergeRequest.author.name}</p>
          <p className={styles.text1}>{mergeRequest.author.handle}</p>
          <Button aria-expanded={showMetadata} aria-label="MRの付帯情報を表示" onClick={() => setShowMetadata((current) => !current)}>
            {showMetadata ? '詳細を隠す' : '詳細'}
          </Button>
          <div className={styles.box3} />
          {reviewActions ? (
            <MockPendingReview
              onDelete={reviewActions.onDeletePending}
              onDiscard={reviewActions.onDiscardReview}
              onEdit={reviewActions.onEditPending}
              onPublish={reviewActions.onPublishReview}
              pending={reviewActions.pending}
            />
          ) : null}
          <Button aria-label={approved ? '承認を取り消す' : 'MRを承認'} compact icon={approved ? <VerifiedOutlinedIcon /> : <ThumbUpAltOutlinedIcon />} kind={approved ? 'secondary' : 'primary'} onClick={onApproveToggle} tone={approved ? 'success' : undefined}>
            {approved ? '承認済み · 取消' : '承認する'}
          </Button>
        </div>
        <MockCollapse open={showMetadata}>
          <div className={styles.stack3}>
            <p className={styles.text1}>{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</p>
            <p className={styles.text5}>·</p>
            <div className={styles.stack4}>
              {mergeRequest.labels.map((label) => <Tag key={label} label={label} />)}
            </div>
          </div>
        </MockCollapse>
        <Tabs
          label="MR詳細タブ"
          onValueChange={(value: ReviewTab) => onSelectTab(value)}
          value={activeTab}
        >
          <Tab icon={<ForumOutlinedIcon className={styles.icon1} />} label={`議論 ${discussionCount}`} value="discussion" />
          <Tab icon={<AccountTreeOutlinedIcon className={styles.icon1} />} label={`変更 ${mergeRequest.files.length}`} value="changes" />
          <Tab icon={<CodeOutlinedIcon className={styles.icon1} />} label="概要" value="overview" />
        </Tabs>
      </div>

      <div className={styles.box4}>
        {activeTab === 'overview' ? (
          <OverviewContent
            mergeRequest={mergeRequest}
            onSelectTab={onSelectTab}
            resolvedIds={resolvedIds}
          />
        ) : null}
        {activeTab === 'changes' ? (
          <div className={styles.box5}>
            <div className={styles.stack5}>
              <MockCommitTimeline commits={commits} onChange={handleTimelineChange} value={timelineValue} />
              <p className={styles.text6}>
                {reviewScope === 'overall'
                  ? 'MR全体 · すべての変更ファイル'
                  : `親コミット → 選択コミット: ${selectedCommit?.parentSHA ?? 'root'} → ${selectedCommit?.sha ?? '—'}`}
              </p>
            </div>
            <MockDiffView
              key={diffKey}
              discussions={mergeRequest.discussions}
              displayMode={displayMode}
              files={scopedFiles}
              contentVersionLabel={contentVersionLabel}
              commentScope={reviewScope}
              onAddComment={reviewActions?.onStartLineComment}
              onOpenDiscussion={onOpenDiscussion}
              onDisplayModeChange={setDisplayMode}
              onSelectPath={onSelectFile}
              selectedPath={selectedFile}
              showDiscussionMarkers={reviewScope === 'overall'}
            />
          </div>
        ) : null}
        {activeTab === 'discussion' ? (
          <div className={styles.box6}>
            <div className={styles.stack6}>
              <div className={styles.stack7}>
                <div>
                  <h2 className={styles.text7}>レビューの議論</h2>
                  <p className={styles.text8}>解決・返信の状態もこの画面で確認できます。</p>
                </div>
                <Tag icon={<CheckCircleOutlineOutlinedIcon />} label={`解決済み ${resolvedIds.length}`} />
              </div>
              <MockDiscussionList
                currentUserHandle="@otata"
                discussions={mergeRequest.discussions}
                onDeleteNote={reviewActions?.onDeleteNote}
                onEditNote={reviewActions?.onEditNote}
                onReply={onReply}
                onToggleResolved={onToggleResolved}
                resolvedIds={resolvedIds}
              />
            </div>
          </div>
        ) : null}
        {activeTab === 'discussion' ? (
          <div className={styles.box7}>
            <div className={styles.box8}>
              <MockReviewComposer
                canResolveReply={Boolean(replyTargetId && mergeRequest.discussions.find((discussion) => discussion.id === replyTargetId && discussion.kind !== 'comment'))}
                key={composerKey ?? `${mergeRequest.id}:${replyTarget ?? 'new'}`}
                draft={draft}
                onAddToReview={reviewActions?.onAddToReview}
                onCancelPosition={reviewActions?.onCancelPosition}
                onCancelReply={onCancelReply}
                onChange={onChangeDraft}
                onSaveDraft={onSaveDraft}
                onSubmit={onSubmitComment}
                position={reviewActions?.position}
                replyResolved={Boolean(replyTargetId && mergeRequest.discussions.find((discussion) => discussion.id === replyTargetId)?.state === 'resolved')}
                replyTarget={replyTarget}
                reviewCount={reviewActions?.pending.length}
              />
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

interface OverviewContentProps {
  mergeRequest: MockMergeRequest
  onSelectTab: (tab: ReviewTab) => void
  resolvedIds: string[]
}

function OverviewContent({
  mergeRequest,
  onSelectTab,
  resolvedIds,
}: OverviewContentProps) {
  const openDiscussionCount = mergeRequest.discussions.filter((discussion) => !resolvedIds.includes(discussion.id) && discussion.state !== 'resolved').length

  return (
    <div className={styles.box6}>
      <div className={styles.stack8}>
        <section className={`${panelFrame()} ${styles.paper1}`}>
          <p className={styles.text9}>説明</p>
          <p className={styles.text10}>{mergeRequest.description}</p>
        </section>

        <section className={`${panelFrame()} ${styles.paper2}`}>
          <div className={styles.stack9}>
            <p className={styles.text1}>{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</p>
            <p className={styles.text5}>·</p>
            <div className={styles.stack4}>
              {mergeRequest.labels.map((label) => <Tag key={label} label={label} />)}
            </div>
          </div>
        </section>

        <div className={styles.stack10}>
          <p className={`${styles.summary} ${styles.checks}`} data-passed={mergeRequest.checksPassed === mergeRequest.checksTotal ? 'true' : undefined}>
            Checks {mergeRequest.checksPassed}/{mergeRequest.checksTotal}
          </p>
          <p className={styles.text1}>変更 {mergeRequest.files.length}ファイル</p>
          <p className={`${styles.summary} ${styles.open}`} data-open={openDiscussionCount > 0 ? 'true' : undefined}>
            未解決 {openDiscussionCount}件
          </p>
          <p className={styles.text1}>承認 {mergeRequest.approvals}/{mergeRequest.requiredApprovals}</p>
          <div className={styles.box9} />
          <Button onClick={() => onSelectTab('discussion')} compact>議論に戻る</Button>
          <Button onClick={() => onSelectTab('changes')} kind="secondary" compact>変更を見る</Button>
        </div>
      </div>
    </div>
  )
}
