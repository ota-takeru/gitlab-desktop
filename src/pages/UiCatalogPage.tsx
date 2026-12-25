import { Freshness, ReadView } from '../components/ReadView'
import { Screen, TopBar } from '../app/shell/Screen'
import CallMergeRoundedIcon from '../ui/icons/CallMergeRounded'
import CheckCircleOutlineRoundedIcon from '../ui/icons/CheckCircleOutlineRounded'
import EditNoteRoundedIcon from '../ui/icons/EditNoteRounded'
import ErrorOutlineRoundedIcon from '../ui/icons/ErrorOutlineRounded'
import HomeRoundedIcon from '../ui/icons/HomeRounded'
import Inventory2OutlinedIcon from '../ui/icons/Inventory2Outlined'
import LockRoundedIcon from '../ui/icons/LockRounded'
import MarkChatUnreadRoundedIcon from '../ui/icons/MarkChatUnreadRounded'
import ScheduleRoundedIcon from '../ui/icons/ScheduleRounded'
import RateReviewOutlinedIcon from '../ui/icons/RateReviewOutlined'
import RefreshRoundedIcon from '../ui/icons/RefreshRounded'
import SettingsOutlinedIcon from '../ui/icons/SettingsOutlined'
import SourceOutlinedIcon from '../ui/icons/SourceOutlined'
import ThumbUpOutlinedIcon from '../ui/icons/ThumbUpOutlined'
import ThumbUpRoundedIcon from '../ui/icons/ThumbUpRounded'
import { Alert } from '../ui/Alert'
import { CountBadge } from '../ui/CountBadge'
import { Tag } from '../ui/Tag'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Tab, Tabs } from '../ui/Tabs'
import { Combobox } from '../ui/Combobox'
import { Field, FieldLabel } from '../ui/Field'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { textClass } from '../ui/textClass'
import surfaces from './surfaces.module.css'
import styles from './UiCatalogPage.module.css'
import { Surface } from '../ui/Surface'
import { tokens, type Mode } from '../tokens'
import { type ComponentType, type ReactNode, useEffect, useRef, useState } from 'react'

import { ClientNavItem } from '../components/ClientNavItem'
import { ConditionSearchField } from '../components/ConditionSearchField'
import { useConfirm, useNotify } from '../components/feedbackContext'
import { AppErrorFallback } from '../components/AppErrorBoundary'
import { labelSwatch } from '../components/LabelSwatch'
import { ListRow } from '../components/ListRow'
import { MergeRequestStateGlyph, MergeRequestStateIcon } from '../components/MergeRequestStateIcon'
import { Kbd, PaneEmpty, PaneHeader, PaneNavigation, PaneStatus } from '../components/Pane'
import { Pager } from '../components/Pager'
import { PipelineStatus } from '../components/PipelineStatus'
import { RelativeTime } from '../components/RelativeTime'
import { ReactionBar } from '../components/ReactionBar'
import { MarkdownToolbar } from '../components/MarkdownToolbar'
import { ResolveToggle } from '../components/ResolveToggle'
import { SettingsSection } from '../components/SettingsSection'
import { StateIcon } from '../components/StateIcon'
import { UnreadDot } from '../components/UnreadDot'
import { StatusBar } from '../components/StatusBar'
import { NotificationBellIcon, NotificationCount } from '../components/NotificationBellIcon'
import { UpdateNavButton } from '../components/UpdateNavButton'
import { UserAvatar } from '../components/UserAvatar'
import { MaximizeProvider } from '../app/shell/AppFrame'
import { NavigationControls } from '../app/shell/NavigationControls'
import { StyleHelperSamples } from './StyleHelperSamples'
import { DiscussionLayout } from '../features/mergeRequests/DiscussionLayout'
import { DiscussionList } from '../features/mergeRequests/DiscussionList'
import { ThreadOutline } from '../features/mergeRequests/ThreadOutline'
import { UnsentRepliesContext } from '../features/mergeRequests/unsentReplies'
import { ReviewComposer } from '../features/mergeRequests/ReviewComposer'
import { NoteBody } from '../features/mergeRequests/SuggestionBlock'
import { DiffViewer } from '../features/mergeRequests/DiffViewer'
import { JobLogLines } from '../features/mergeRequests/JobLog'
import { MergeRequestTab } from '../features/mergeRequests/MergeRequestTabs'
import { useReorder } from '../components/useReorder'
import { KeyboardShortcutsDialog } from '../features/KeyboardShortcutsDialog'
import { ProjectShortcuts } from '../features/projects/ProjectView'
import { GitLabUserAvatar } from '../features/shared/GitLabUserAvatar'
import { UserNavigation, type UserTab } from '../features/users/UserView'
import { GitLabUserLink } from '../components/GitLabUserLink'
import { MarkdownLinkProvider } from '../components/MarkdownLinks'
import type { AwardEmoji } from '../types/gitlab'

/** A file `catalog/<Name>.section.tsx`: one section of the catalog, so parallel steps add sections without editing this page. */
type CatalogSection = {
  /** The suffix of the section's `catalog-*` id, which also names its screenshots. */
  id: string
  title: string
  /** Where the section goes among the others: lower comes first. */
  order: number
  Samples: ComponentType
}

const catalogSections = Object.values(import.meta.glob<CatalogSection>('./catalog/*.section.tsx', { eager: true }))
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))

/** A section of the catalog on a card: CardContent's padding (20px, or 16px with `size="sm"`), with the items in a column 16px apart unless `flat`. */
function CatalogCard({ children, size = 'md', flat = false, id }: { children: ReactNode; size?: 'sm' | 'md'; flat?: boolean; id: string }) {
  return (
    <Surface renderAs="section" outline="panel" className={surfaces.card} id={id}>
      <div className={size === 'sm' ? surfaces.content : surfaces.contentWide}>
        {flat ? children : <div className={surfaces.stack}>{children}</div>}
      </div>
    </Surface>
  )
}

const divider = surfaces.divider

/** `section` is the suffix of a `catalog-*` id, e.g. `#foundation/catalog?section=review`. */
export function UiCatalogPage({ mode, section }: { mode: Mode; section?: string }) {
  useEffect(() => {
    if (section) document.getElementById(`catalog-${section}`)?.scrollIntoView()
  }, [section])
  return (
    <div className={surfaces.page}>
      <div className={surfaces.heading}>
        <h1 className={textClass('paneTitle')}>
          UIカタログ
        </h1>
        <p className={`${textClass('lead', { tone: 'muted' })} ${surfaces.lead}`}>
          クライアントで共有している部品の一覧です。表示サンプルで、GitLabへの取得・投稿は行いません。
        </p>
      </div>

      <div className={styles.pair}>
        <CatalogCard id="catalog-status-pills">
          <h2 className={textClass('sectionHeading')}>
            Status pills
          </h2>
          <hr className={divider} />
          <div className={styles.wrapRow}>
            <Tag>未確認</Tag>
            <Tag tone="success">接続済み</Tag>
            <Tag tone="info">確認中</Tag>
            <Tag>未接続</Tag>
            <Tag tone="danger">エラー</Tag>
          </div>
        </CatalogCard>

        <CatalogCard id="catalog-feedback">
          <h2 className={textClass('sectionHeading')}>
            Feedback
          </h2>
          <hr className={divider} />
          <div className={styles.sampleColumn}>
            <Alert icon={<CheckCircleOutlineRoundedIcon />} tone="success">
              Rust runtime に接続できました。
            </Alert>
            <Alert icon={<ScheduleRoundedIcon />} tone="info">
              接続設定を確認しています。
            </Alert>
            <Alert icon={<ErrorOutlineRoundedIcon />} tone="danger">
              接続先を確認できませんでした。
            </Alert>
            <CatalogFeedbackActions />
          </div>
        </CatalogCard>
      </div>

      <CatalogCard id="catalog-controls">
        <h2 className={textClass('sectionHeading')}>
          Controls
        </h2>
        <span className={textClass('meta', { tone: 'muted' })}>
          表示サンプル（設定は保存されません）
        </span>
        <hr className={divider} />
        <div className={styles.fieldRow}>
          <Field className={styles.grow}><FieldLabel>GitLab URL</FieldLabel><Input disabled placeholder="接続後に設定" /></Field>
          <Button disabled variant="solid">
            保存
          </Button>
          <Button disabled variant="outline">
            キャンセル
          </Button>
        </div>
        <Field><FieldLabel>ユーザー候補（サンプル）</FieldLabel><Combobox disabled itemToString={(option) => option.name} items={[{ id: '42', name: '検証ユーザー @sample' }]} onValueChange={() => undefined} value={null} /></Field>
        <div className={styles.badgeRow}><CountBadge label="未読 3" icon={<MarkChatUnreadRoundedIcon />} count={3} /><Tag icon={<EditNoteRoundedIcon />}>Draft</Tag><Tag icon={<MergeRequestStateGlyph state="opened" />} tone="success">Open</Tag></div>
        <div className={`${styles.badgeRow} ${styles.wrap}`}>{/* Label colours are GitLab data; theme colours stand in for them here. */}<Tag icon={labelSwatch(tokens[mode].error)}>bug</Tag><Tag icon={labelSwatch(tokens[mode].info)}>review</Tag><Tag>色不明のラベル</Tag></div>
      </CatalogCard>

      <SearchFieldSamples />

      <CatalogCard id="catalog-page-parts">
        <h2 className={textClass('sectionHeading')}>
          Page parts
        </h2>
        <span className={textClass('meta', { tone: 'muted' })}>
          一覧画面の見出し、相対時刻、CI状態、ページ移動の共通表示（サンプル）
        </span>
        <hr className={divider} />
        <Surface outline="inset" className={`${styles.listFrame} ${styles.clip}`}>
          <PaneHeader actions={<IconButton label="更新（サンプル）" disabled><RefreshRoundedIcon /></IconButton>} subtitle="一覧ペインの見出し（サンプル）" title="ペイン見出し" />
          <PaneStatus>2件取得<Freshness state={{ data: 2, error: null, stale: true, refreshing: true }} prefix=" · " /></PaneStatus>
          <ReadView state={{ data: true, error: null }}>
            {() => <ul className={styles.list}>
            <ListRow leading={<MergeRequestStateIcon state="opened" />} leadingLine="itemTitle" onOpen={() => undefined} selected>
              <h6 className={textClass('itemTitle')}>選択中の行（サンプル）</h6>
              <span className={textClass('meta', { tone: 'muted' })}>group/project !12</span>
            </ListRow>
            <ListRow leading={<MergeRequestStateIcon state="merged" />} leadingLine="itemTitle" onOpen={() => undefined}>
              <h6 className={textClass('itemTitle')}>通常の行（サンプル）</h6>
              <span className={textClass('meta', { tone: 'muted' })}>group/project !11</span>
            </ListRow>
            <ListRow leading={<MergeRequestStateIcon state="opened" />} leadingLine="itemTitle" onOpen={() => undefined} previewing>
              <h6 className={textClass('itemTitle')}>プレビュー中の行（サンプル）</h6>
              <span className={textClass('meta', { tone: 'muted' })}>group/project !10</span>
            </ListRow>
          </ul>}
          </ReadView>
        </Surface>
        <Surface outline="inset" className={`${styles.listFrame} ${styles.clip}`}>
          <PaneHeader actions={<IconButton label="更新（タブ付きサンプル）" disabled><RefreshRoundedIcon /></IconButton>} navigation={<PaneNavigation heading={<div className={textClass('paneTitle', { truncate: true })}>サンプルの名前</div>} tabs={<Tabs label="並列の一覧（サンプル）" value="first"><Tab label="一覧A" value="first" /><Tab label="一覧B" value="second" /></Tabs>} />} title="タブで切り替える一覧（サンプル）" />
          <PaneStatus>並列の一覧は名前の下のタブで切り替える</PaneStatus>
        </Surface>
        <div className={styles.controlRow}><Kbd>J</Kbd><Kbd>K</Kbd><span className={textClass('meta', { tone: 'muted' })}>キーボード操作の表示</span></div>
        <div className={styles.marks}>
          <RelativeTime prefix="更新" value="2026-01-01T09:00:00.000Z" />
          <PipelineStatus status="success" />
          <PipelineStatus status="failed" />
          <PipelineStatus status="running" />
          <PipelineStatus status="manual" />
          <PipelineStatus status={null} />
          <PipelineStatus prefix="" status="canceled" />
        </div>
        <span className={textClass('meta', { tone: 'muted' })}>一覧の行では状態を文字ではなく形・色・数で示す（名前はツールチップ）</span>
        <div className={styles.marks}>
          <MergeRequestStateIcon state="opened" />
          <StateIcon icon={<EditNoteRoundedIcon />} label="Draft" />
          <PipelineStatus iconOnly status="success" />
          <PipelineStatus iconOnly status="failed" />
          <PipelineStatus iconOnly status="running" />
          <PipelineStatus iconOnly status="manual" />
          <StateIcon count={0} icon={<ThumbUpOutlinedIcon />} label="未承認" />
          <StateIcon count={2} icon={<ThumbUpOutlinedIcon />} label="2人が承認済み" tone="success" />
          <StateIcon count={2} icon={<ThumbUpRoundedIcon />} label="自分が承認済み" tone="success" />
          <UnreadDot attention label="未読" />
          <UnreadDot attention={false} label="未読（自分宛てではない）" />
          <StateIcon icon={<HomeRoundedIcon />} label="デフォルト" tone="info" />
          <StateIcon icon={<LockRoundedIcon />} label="保護" tone="warning" />
          <StateIcon icon={<CallMergeRoundedIcon />} label="マージ済み" tone="secondary" />
          <StateIcon icon={<Inventory2OutlinedIcon />} label="アーカイブ済み" />
        </div>
        <Pager hasNext hasPrevious onNext={() => undefined} onPrevious={() => undefined} page={2} summary="20件取得" />
      </CatalogCard>

      <CatalogCard size="sm" flat id="catalog-error-recovery">
        <h2 className={textClass('sectionHeading')}>画面エラーからの復旧</h2>
        <AppErrorFallback embedded onGoToConnectionSettings={() => undefined} onRetry={() => undefined} retryCount={1} />
      </CatalogCard>
      <div className={styles.review} id="catalog-review">
        <h2 className={textClass('sectionHeading')}>レビュー入力と差分</h2>
        <span className={textClass('meta', { tone: 'muted' })}>表示サンプルです。GitLabへの取得・投稿は行いません。</span>
        <ReviewComposer disabled value="MR全体へのコメントの表示例です。" onChange={() => undefined} onCancelReply={() => undefined} onClearPosition={() => undefined} onSaveDraft={async () => false} onSubmitComment={async () => false} onUploadAttachment={async () => null} />
        <DiscussionLayout composer={null} navigator={<ThreadOutline discussions={[catalogDiscussion]} filter="all" olderNotLoaded={false} onSelect={() => undefined} unreadNoteIds={[]} />} side={null} threads={<CatalogReplyThread />} />
        <JobLogLines label="ジョブログ（サンプル）" lines={[[{ bold: true, fg: 'cyan', text: 'Preparing the "docker" executor' }], [{ bold: true, fg: 'green', text: '$ npm test' }], [{ text: '  ✓ 12 tests passed' }], [{ fg: 'yellow', text: 'warning: deprecated option' }], [{ bold: true, fg: 'red', text: 'ERROR: Job failed: exit code 1' }]]} />
        <MaximizeProvider>
          <Screen className={styles.diffExample} hideHeaderOnMaximize header={<TopBar>変更</TopBar>} scroll={false}>
            <DiffViewer reviewContext={{ instanceUrl: "https://catalog.invalid", userId: "catalog", projectId: "example", mergeRequestIid: "1", revision: "catalog-v1" }} allowComments diffs={[catalogDiff]} lineComposer={{ position: catalogPosition, node: <ReviewComposer disabled inlineTarget suggestionLines={() => null} targetPosition={catalogPosition} value="変更の意図を確認する複数行コメントの表示例です。" onChange={() => undefined} onCancelReply={() => undefined} onClearPosition={() => undefined} onSaveDraft={async () => false} onSubmitComment={async () => false} /> }} selectedFile="example.ts" selectedPosition={catalogPosition} view="diff" onComment={() => undefined} onSelectFile={() => undefined} onViewChange={() => undefined} />
          </Screen>
        </MaximizeProvider>
        <div className={styles.note}><NoteBody actions={{ currentUserId: 'catalog', disabled: true, headSha: null, onApply: async () => false }} note={catalogSuggestionNote} /></div>
      </div>

      <CatalogCard id="catalog-empty-state">
        <h2 className={textClass('sectionHeading')}>PaneEmpty</h2>
        <span className={textClass('meta', { tone: 'muted' })}>一覧ペインが空・未選択のときの表示（サンプル）</span>
        <hr className={divider} />
        <Surface outline="inset" className={styles.listFrame}>
          <PaneEmpty description="検索条件を変えるか、別のページを取得してください。" icon={<SourceOutlinedIcon />} title="表示するデータがありません">
            <Button variant="outline">条件をクリア</Button>
          </PaneEmpty>
        </Surface>
      </CatalogCard>

      <CatalogFrameParts />

      {catalogSections.map(({ id, Samples, title }) => (
        <CatalogCard size="sm" id={`catalog-${id}`} key={id}>
          <h2 className={textClass('sectionHeading')}>{title}</h2>
          <Samples />
        </CatalogCard>
      ))}

      <CatalogCard size="sm" id="catalog-style-helpers">
        <h2 className={textClass('sectionHeading')}>Style helpers (CSS Modules)</h2>
        <StyleHelperSamples />
      </CatalogCard>
    </div>
  )
}

function SearchFieldSamples() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [word, setWord] = useState('')
  const [order, setOrder] = useState('updated_at')
  return (
    <CatalogCard id="catalog-search-field">
      <h2 className={textClass('sectionHeading')}>Search field</h2>
      <ConditionSearchField
        appliedLabel="適用中の条件"
        inputRef={inputRef}
        label="検索"
        menu={{ id: 'catalog-search-options', label: '条件', onChoose: () => undefined, options: [{ kind: 'author', label: '作成者' }, { kind: 'label', label: 'ラベル' }], title: '条件を追加' }}
        onChange={setWord}
        placeholder="検索"
        submitLabel="検索する"
        submitTooltip="Enter で検索"
        tags={[{ key: 'project', label: 'sample/project' }, { key: 'author', label: '作成者: 検証ユーザー', onRemove: () => undefined, removeLabel: '作成者を外す' }]}
        value={word}
      />
      <div className={styles.controlRow}>
        <Select appearance="pill" items={[{ value: 'updated_at', label: '更新日' }, { value: 'created_at', label: '作成日' }]} label="並び順" onValueChange={setOrder} value={order} />
        <Input placeholder="size small" />
        <Input placeholder="size sm" size="sm" />
      </div>
    </CatalogCard>
  )
}

const catalogDiff = { oldPath: 'example.ts', newPath: 'example.ts', diff: '@@ -1,5 +1,6 @@\n /** Feature flags read at startup. */\n-export const enabled = false\n+export const enabled = true\n+const retries = 3\n export function label(name: string): string {\n-  return `flag: ${name}`\n+  return `flag: ${name} (${retries})`\n-}\n\\ No newline at end of file\n+}\n', newFile: false, deletedFile: false, renamedFile: false, tooLarge: false, collapsed: false }
/** A comment on new lines 2–5, shown as a chosen range with its editor under line 5. */
const catalogPosition = { baseSha: '', headSha: '', lineRange: { end: { newLine: 5, newPosition: 5, oldPosition: 5 }, hunk: { newCount: 6, newStart: 1, oldCount: 5, oldStart: 1 }, start: { newLine: 2, newPosition: 2, oldPosition: 3 } }, newLine: 5, newPath: 'example.ts', oldPath: 'example.ts', positionType: 'text' as const, startSha: '' }
const catalogSuggestionNote = {
  author: { id: 'catalog-reviewer', name: '検証ユーザー', username: 'sample' },
  body: 'リトライ回数は表示しない方が読みやすそうです。\n\n```suggestion\n  return `flag: ${name}`\n```',
  suggestions: [{ appliable: true, applied: false, fromContent: '  return `flag: ${name} (${retries})`\n', fromLine: 5, id: '1', toContent: '  return `flag: ${name}`\n', toLine: 5 }],
}

const catalogAuthor = { id: 'catalog-reviewer', name: 'Reviewer', username: 'reviewer' }
const catalogDiscussion = {
  id: 'catalog-thread',
  individualNote: false,
  notes: [{ author: catalogAuthor, body: '**この条件**は `null` のときも通りますか？', createdAt: '2026-01-05T09:00:00Z', id: 'catalog-note', position: null, resolvable: true, resolved: false, system: false }],
}

/** A thread with its reply editor, and the reply being edited once it is closed; nothing is sent to GitLab. */
function CatalogReplyThread() {
  const [replying, setReplying] = useState(false)
  const [body, setBody] = useState('')
  return (
    <UnsentRepliesContext value={{ keyOf: (id) => id, saved: new Map([[catalogDiscussion.id, body]]) }}>
    <DiscussionList
      currentUserId="catalog-user"
      discussions={[catalogDiscussion]}
      onDelete={async () => false}
      onEdit={async () => false}
      onReply={() => setReplying(true)}
      onResolve={async () => false}
      replyComposer={<ReviewComposer onCancelReply={() => setReplying(false)} onChange={setBody} onClearPosition={() => undefined} onSaveDraft={async () => false} onSubmitComment={async () => false} onUploadAttachment={async () => null} replyAuthor={catalogAuthor.name} replyDiscussionId={catalogDiscussion.id} value={body} />}
      replyDiscussionId={replying ? catalogDiscussion.id : undefined}
    />
    </UnsentRepliesContext>
  )
}

/** The themed confirmation, the undo notice and the shortcut list; nothing is sent to GitLab. */
function CatalogFeedbackActions() {
  const confirm = useConfirm()
  const notify = useNotify()
  const [shortcuts, setShortcuts] = useState(false)
  return (
    <div className={styles.wrapRow}>
      <Button onClick={() => void confirm({ confirmLabel: '破棄する', destructive: true, message: '確認ダイアログの表示例です。', title: '入力を破棄しますか？' })} variant="outline">確認ダイアログ</Button>
      <Button onClick={() => notify({ actionLabel: '元に戻す', message: '入力を破棄しました', onAction: () => undefined })} variant="outline">元に戻す通知</Button>
      <Button onClick={() => notify({ actionLabel: '@sato を設定', message: 'コメントを投稿しました。レビュアーが未設定です。', onAction: () => undefined, onDismiss: () => undefined, persistent: true })} variant="outline">閉じるまで残る通知</Button>
      <Button onClick={() => setShortcuts(true)} variant="outline">ショートカット一覧</Button>
      <KeyboardShortcutsDialog onClose={() => setShortcuts(false)} open={shortcuts} />
    </div>
  )
}

const catalogProjects: Record<string, { name: string; pathWithNamespace: string }> = {
  '101': { name: 'desktop-client', pathWithNamespace: 'platform/desktop-client' },
  '102': { name: 'api-gateway', pathWithNamespace: 'platform/api-gateway' },
  '103': { name: 'docs', pathWithNamespace: 'handbook/docs' },
}

/** The client's frame: navigation items, settings blocks, the status bar, avatars and small markers. */
function CatalogFrameParts() {
  const [resolved, setResolved] = useState(false)
  return (
    <>
      <CatalogCard id="catalog-sidebar">
        <h2 className={textClass('sectionHeading')}>サイドバーの項目</h2>
        <span className={textClass('meta', { tone: 'muted' })}>場所の項目（選択中・通常・未接続で無効）、件数を控えめなタグで示す通知ボタン（展開時は行末、折りたたみ時はベルと並べる。あり・なし・開いている・10件以上・続きあり）、折りたたみ時のアイコン表示、更新があるときだけ出る更新ボタン（入力の保存待ちで無効）、下端のアカウントと設定（サンプル）</span>
        <hr className={divider} />
        <div className={styles.navSamples}>
          <Surface outline="inset" className={`${styles.navFrame} ${styles.navWide}`}>
            <ClientNavItem collapsed={false} icon={<RateReviewOutlinedIcon />} label="MR一覧" onClick={() => undefined} selected title="MR一覧" />
            <ClientNavItem collapsed={false} disabled icon={<SourceOutlinedIcon />} label="プロジェクト" onClick={() => undefined} selected={false} title="プロジェクト" />
            <ClientNavItem collapsed={false} icon={<NotificationBellIcon count={3} withCount={false} />} label="通知" onClick={() => undefined} selected={false} title="通知 3件" trailing={<NotificationCount count={3} />} />
            <ClientNavItem collapsed={false} icon={<NotificationBellIcon count={0} />} label="通知" onClick={() => undefined} selected title="通知" />
            <UpdateNavButton collapsed={false} onClick={() => undefined} version="0.8.0" />
            <div className={styles.account}>
              <UserAvatar id="a" name="Reviewer" size={24} />
              <span className={`${textClass('meta', { truncate: true })} ${styles.accountName}`}>@reviewer</span>
              <SettingsOutlinedIcon className={styles.accountIcon} />
            </div>
          </Surface>
          <Surface outline="inset" className={`${styles.navFrame} ${styles.navNarrow}`}>
            <ClientNavItem collapsed icon={<RateReviewOutlinedIcon />} label="MR一覧" onClick={() => undefined} selected title="MR一覧" />
            <ClientNavItem collapsed icon={<SourceOutlinedIcon />} label="プロジェクト" onClick={() => undefined} selected={false} title="プロジェクト" />
            <ClientNavItem collapsed icon={<NotificationBellIcon count={12} />} label="通知" onClick={() => undefined} selected={false} title="通知 12件" />
            <ClientNavItem collapsed icon={<NotificationBellIcon count={4} more />} label="通知" onClick={() => undefined} selected={false} title="通知 4件以上" />
            <UpdateNavButton collapsed onClick={() => undefined} version="0.8.0" />
            <div className={styles.settings}>
              <SettingsOutlinedIcon className={styles.settingsIcon} />
            </div>
          </Surface>
        </div>
      </CatalogCard>

      <CatalogCard id="catalog-navigation-controls">
        <h2 className={textClass('sectionHeading')}>左上の移動ボタン</h2>
        <span className={textClass('meta', { tone: 'muted' })}>サイドバーの開閉、戻る、進む。サイドバーの展開時、折りたたみ時（進む先なし）、差分の最大化中（開閉なし）</span>
        <hr className={divider} />
        <div className={styles.navSamples}>
          <div className={styles.cornerSample}><NavigationControls canGoBack canGoForward onStep={() => undefined} sidebar={{ collapsed: false, onToggle: () => undefined }} /></div>
          <div className={styles.cornerSample}><NavigationControls canGoBack canGoForward={false} onStep={() => undefined} sidebar={{ collapsed: true, onToggle: () => undefined }} /></div>
          <div className={styles.cornerSample}><NavigationControls canGoBack canGoForward onStep={() => undefined} /></div>
        </div>
      </CatalogCard>

      <CatalogCard id="catalog-status-bar">
        <h2 className={textClass('sectionHeading')}>ステータスバー</h2>
        <span className={textClass('meta', { tone: 'muted' })}>接続や更新の問題があるときだけ出る24px高の下部ステータスバー。知らせることがなければ高さは0（サンプル）</span>
        <hr className={divider} />
        <div className={styles.sampleColumn}>
          <StatusBar>GitLabに接続できません · 保存済みデータを表示中 · https://gitlab.example.com</StatusBar>
          <StatusBar trailing={<span className={textClass('meta', { tone: 'muted', truncate: true })}>更新を確認できませんでした</span>} />
        </div>
      </CatalogCard>

      <CatalogCard id="catalog-settings-section">
        <h2 className={textClass('sectionHeading')}>SettingsSection</h2>
        <div>
          <SettingsSection description="この端末での配色" id="sample-settings-display" title="表示">
            <p className={textClass('body', { tone: 'muted' })}>設定画面の各ブロックは罫線で区切り、カードにしない（サンプル）。</p>
          </SettingsSection>
        </div>
      </CatalogCard>

      <CatalogCard id="catalog-user-navigation">
        <h2 className={textClass('sectionHeading')}>ユーザーの一覧</h2>
        <CatalogUserNavigation />
      </CatalogCard>
      <div className={styles.pair}>
        <CatalogCard id="catalog-avatars">
          <h2 className={textClass('sectionHeading')}>アバター</h2>
          <span className={textClass('meta', { tone: 'muted' })}>画像がないときの頭文字（4色）と、GitLabの画像を取得していないときの表示</span>
          <hr className={divider} />
          <div className={styles.avatarRow}>
            {catalogAvatarUsers.map((user) => <UserAvatar id={user.id} key={user.id} name={user.name} />)}
            <UserAvatar id="a" name="Aoki" size={24} />
            <GitLabUserAvatar sessionId={null} user={{ id: 'catalog-user', name: '検証ユーザー', username: 'sample' }} />
          </div>
        </CatalogCard>

        <CatalogCard id="catalog-mr-state-icons">
          <h2 className={textClass('sectionHeading')}>MergeRequestStateIcon</h2>
          <span className={textClass('meta', { tone: 'muted' })}>サイドバーのタブで使うMRの状態</span>
          <hr className={divider} />
          <div className={styles.states}>
            {['opened', 'merged', 'closed', 'unknown'].map((state) => <div className={styles.stateRow} key={state}><MergeRequestStateIcon state={state} /><span className={textClass('meta', { tone: 'muted' })}>{state}</span></div>)}
          </div>
        </CatalogCard>

        <CatalogCard id="catalog-project-shortcuts">
          <h2 className={textClass('sectionHeading')}>プロジェクトのショートカット</h2>
          <span className={textClass('meta', { tone: 'muted' })}>お気に入りと最近開いたプロジェクト（サンプル）</span>
          <hr className={divider} />
          <Surface outline="inset" className={`${styles.listFrame} ${styles.clip}`}>
            <ProjectShortcuts ids={['101', '102']} label="お気に入り" labelOf={(id) => catalogProjects[id]} onOpen={() => undefined} secondaryIds={['103', '104']} secondaryLabel="最近" />
          </Surface>
        </CatalogCard>

        <CatalogCard id="catalog-markdown-toolbar">
          <h2 className={textClass('sectionHeading')}>MarkdownToolbar</h2>
          <span className={textClass('meta', { tone: 'muted' })}>カーソル位置で有効な書式のボタンを塗って示す（太字と箇条書きの例）</span>
          <hr className={divider} />
          <MarkdownToolbar active="bold bulletList" onFormat={() => undefined} />
        </CatalogCard>

        <CatalogCard id="catalog-resolve-toggle">
          <h2 className={textClass('sectionHeading')}>ResolveToggle</h2>
          <span className={textClass('meta', { tone: 'muted' })}>スレッドの解決状態の表示と切り替えを兼ねるボタン</span>
          <hr className={divider} />
          <div className={styles.controlRow}>
            <ResolveToggle onToggle={setResolved} resolved={resolved} />
            <ResolveToggle onToggle={() => undefined} resolved />
            <ResolveToggle onToggle={() => undefined} pending resolved={false} />
          </div>
        </CatalogCard>

        <CatalogCard id="catalog-reaction-bar">
          <h2 className={textClass('sectionHeading')}>ReactionBar</h2>
          <span className={textClass('meta', { tone: 'muted' })}>コメントとMR説明の絵文字リアクション。自分が付けたものは選択状態、ツールチップに付けた人（サンプル）。＋で検索・分類・グリッドの絵文字ピッカーを開く</span>
          <hr className={divider} />
          <CatalogReactions />
          <ReactionBar awards={[]} currentUserId="42" disabled label="リアクションのないコメント" onToggle={() => undefined} />
        </CatalogCard>

        <CatalogCard id="catalog-mr-tabs">
          <h2 className={textClass('sectionHeading')}>サイドバーのMRタブ</h2>
          <span className={textClass('meta', { tone: 'muted' })}>固定・選択中・Draft・承認済み（塗りは自分を含む）、展開時と折りたたみ時（サンプル）</span>
          <hr className={divider} />
          <CatalogMrTabs />
        </CatalogCard>
      </div>
    </>
  )
}

const catalogTabs = [
  { mrRef: { projectId: '101', iid: '42' }, pinned: true, approval: { byMe: true, count: 2 }, meta: { title: 'MR一覧の検索結果をSQLiteキャッシュから再利用する', state: 'opened', projectPath: 'platform/desktop-client' } },
  { mrRef: { projectId: '101', iid: '39' }, pinned: false, approval: { byMe: false, count: 1 }, meta: { title: 'Draft: 差分ビューの行描画を可視範囲だけに制限する', state: 'opened', projectPath: 'platform/desktop-client' } },
  { mrRef: { projectId: '7', iid: '64' }, pinned: false, approval: undefined, meta: { title: 'レビュー検索用のローカルインデックスを追加する', state: 'merged', projectPath: 'data/catalog' } },
]

function CatalogReactions() {
  const me = { id: '42', name: '自分', username: 'me' }
  const [awards, setAwards] = useState<AwardEmoji[]>([
    { name: 'thumbsup', user: { id: '7', name: '佐藤', username: 'sato' } },
    { name: 'thumbsup', user: me },
    { name: 'eyes', user: { id: '8', name: '鈴木', username: 'suzuki' } },
    { name: 'sushi', user: { id: '8', name: '鈴木', username: 'suzuki' } },
    { name: 'party_parrot', user: { id: '7', name: '佐藤', username: 'sato' } },
  ])
  return <ReactionBar awards={awards} currentUserId={me.id} label="サンプルのコメント" onToggle={(name, add) => setAwards((current) => add ? [...current, { name, user: me }] : current.filter((award) => !(award.name === name && award.user.id === me.id)))} />
}

function CatalogMrTabs() {
  const reorder = useReorder({ axis: 'y', keys: catalogTabs.map((tab) => `${tab.mrRef.projectId}-${tab.mrRef.iid}`), onMove: () => undefined })
  const tabs = (collapsed: boolean) => (
    <Surface renderAs="ul" outline="inset" className={`${styles.navFrame} ${styles.tabList} ${collapsed ? styles.navNarrow : styles.navWide}`}>
      {catalogTabs.map((tab, index) => <MergeRequestTab approval={tab.approval} collapsed={collapsed} key={tab.mrRef.iid} meta={tab.meta} mrRef={tab.mrRef} onClose={tab.pinned ? undefined : () => undefined} onOpen={() => undefined} onTogglePin={() => undefined} pinned={tab.pinned} reorder={reorder} selected={index === 1} />)}
    </Surface>
  )
  return <div className={styles.navSamples}>{tabs(false)}{tabs(true)}</div>
}

/** Ids whose character sums fall on each of the four avatar tones. */
const catalogAvatarUsers = [
  { id: 'a', name: 'Aoki' },
  { id: 'b', name: 'Baba' },
  { id: 'c', name: 'Chiba' },
  { id: 'd', name: 'Doi' },
]

function CatalogUserNavigation() {
  const [tab, setTab] = useState<UserTab>('mrs')
  const user = { id: '7', name: '検証ユーザー', username: 'sample' }
  return <MarkdownLinkProvider instanceUrl="https://fixture.invalid" open={() => setTab('mrs')}>
    <p className={textClass('body')}>コメントの作成者: <GitLabUserLink user={user} /></p>
    <PaneHeader navigation={<UserNavigation onTabChange={setTab} tab={tab} user={user} />} title={tab === 'mrs' ? '作成したMR' : 'プロジェクト'} />
  </MarkdownLinkProvider>
}
