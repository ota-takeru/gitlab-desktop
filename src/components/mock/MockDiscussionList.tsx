import CheckCircleOutlineOutlinedIcon from '../../ui/icons/CheckCircleOutlineOutlined'
import DeleteOutlineOutlinedIcon from '../../ui/icons/DeleteOutlineOutlined'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import ExpandMoreOutlinedIcon from '../../ui/icons/ExpandMoreOutlined'
import ForumOutlinedIcon from '../../ui/icons/ForumOutlined'
import ReplyOutlinedIcon from '../../ui/icons/ReplyOutlined'
import UndoOutlinedIcon from '../../ui/icons/UndoOutlined'
import { Button } from '../../ui/Button'
import { Tag } from '../../ui/Tag'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { IconButton } from '../../ui/IconButton'
import { Field, FieldError, FieldLabel } from '../../ui/Field'
import { TextArea } from '../../ui/TextArea'
import { useState } from 'react'

import type { MockDiscussion } from '../../mock/fixtures'
import type { MockCommentPosition } from '../../mock/reviewTypes'
import { MockCollapse } from './MockCollapse'
import { MockMarkdown } from './MockMarkdown'
import styles from './MockDiscussionList.module.css'
import { hairline, panelFrame } from '../../ui/lines'

interface MockDiscussionListProps {
  discussions: MockDiscussion[]
  resolvedIds: string[]
  onReply: (discussionId: string) => void
  onToggleResolved: (discussionId: string) => void
  currentUserHandle?: string
  onEditNote?: (discussionId: string, body: string, replyId?: string) => void
  onDeleteNote?: (discussionId: string, replyId?: string) => void
}

export function MockDiscussionList({
  discussions,
  resolvedIds,
  onReply,
  onToggleResolved,
  currentUserHandle = '@otata',
  onEditNote,
  onDeleteNote,
}: MockDiscussionListProps) {
  if (discussions.length === 0) {
    return (
      <div className={`${panelFrame()} ${styles.emptyState}`}>
        <ForumOutlinedIcon className={styles.emptyIcon} />
        <p className={styles.emptyTitle}>議論はまだありません</p>
        <p className={styles.emptyHint}>最初のコメントを下書きできます。</p>
      </div>
    )
  }

  return (
    <div className={styles.discussionStack}>
      {discussions.map((discussion) => {
        const isResolved = resolvedIds.includes(discussion.id) || discussion.state === 'resolved'
        return (
          <DiscussionCard
            key={discussion.id}
            currentUserHandle={currentUserHandle}
            discussion={discussion}
            isResolved={isResolved}
            onDeleteNote={onDeleteNote}
            onEditNote={onEditNote}
            onReply={onReply}
            onToggleResolved={onToggleResolved}
          />
        )
      })}
    </div>
  )
}

type EditTarget = 'root' | `reply:${string}`
type DeleteTarget = 'root' | `reply:${string}`

function DiscussionCard({
  discussion,
  isResolved,
  onReply,
  onToggleResolved,
  currentUserHandle,
  onEditNote,
  onDeleteNote,
}: {
  discussion: MockDiscussion
  isResolved: boolean
  onReply: (discussionId: string) => void
  onToggleResolved: (discussionId: string) => void
  currentUserHandle: string
  onEditNote?: (discussionId: string, body: string, replyId?: string) => void
  onDeleteNote?: (discussionId: string, replyId?: string) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const [editingTarget, setEditingTarget] = useState<EditTarget>()
  const [editDraft, setEditDraft] = useState('')
  const [editError, setEditError] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>()

  // Existing fixtures omit kind, so an omitted kind remains the full GitLab
  // discussion/thread shape for backwards-compatible mock rendering.
  const isThread = discussion.kind !== 'comment'
  const position = getPositionLabel(discussion.position, discussion.file, discussion.line)
  const canEditRoot = Boolean(onEditNote) && !discussion.deleted && discussion.author.handle === currentUserHandle
  const canDeleteRoot = Boolean(onDeleteNote) && !discussion.deleted && discussion.author.handle === currentUserHandle

  const beginEdit = (target: EditTarget, body: string) => {
    setEditingTarget(target)
    setEditDraft(body)
    setEditError(false)
  }

  const cancelEdit = () => {
    setEditingTarget(undefined)
    setEditDraft('')
    setEditError(false)
  }

  const saveEdit = (replyId?: string) => {
    if (!editDraft.trim()) {
      setEditError(true)
      return
    }
    onEditNote?.(discussion.id, editDraft.trim(), replyId)
    cancelEdit()
  }

  const confirmDelete = () => {
    if (!deleteTarget) return
    const replyId = deleteTarget === 'root' ? undefined : deleteTarget.slice('reply:'.length)
    onDeleteNote?.(discussion.id, replyId)
    setDeleteTarget(undefined)
  }

  return (
    <article className={`${panelFrame()} ${styles.discussion}`} data-resolved={isResolved ? 'true' : undefined}>
      <div className={styles.discussionStack}>
        <div className={styles.authorRow}>
          <div className={styles.avatar}>{discussion.author.initials}</div>
          <div className={styles.authorInfo}>
            <p className={styles.authorName}>{discussion.author.name}</p>
            <p className={styles.authorMeta}>{discussion.author.handle} · {discussion.createdAt}{discussion.edited ? ' · 編集済み' : ''}</p>
          </div>
          <div className={styles.spacer} />
          {canEditRoot ? (
            <IconButton label="コメントを編集" onClick={() => beginEdit('root', discussion.body)}>
              <EditOutlinedIcon className={styles.noteActionIcon} />
            </IconButton>
          ) : null}
          {canDeleteRoot ? (
            <IconButton label="コメントを削除" onClick={() => setDeleteTarget('root')}>
              <DeleteOutlineOutlinedIcon className={styles.noteActionIcon} />
            </IconButton>
          ) : null}
          {isThread ? (
            isResolved ? <Tag icon={<CheckCircleOutlineOutlinedIcon />} label="解決済み" tone="success" filled /> : <Tag label="未解決" tone="warning" filled />
          ) : null}
          <IconButton label={expanded ? '議論を折りたたむ' : '議論を展開する'} onClick={() => setExpanded((current) => !current)}>
            <ExpandMoreOutlinedIcon className={styles.expandMark} data-expanded={expanded ? 'true' : undefined} />
          </IconButton>
        </div>
        {position ? (
          <div className={styles.positionRow}>
            <code className={styles.positionCode}>
              {position}
            </code>
            <p className={styles.positionLabel}>行コメント</p>
          </div>
        ) : null}
        <MockCollapse open={expanded}>
          <div className={styles.discussionStack}>
            {editingTarget === 'root' ? (
              <NoteEditor
                error={editError}
                label="コメントを編集"
                value={editDraft}
                onCancel={cancelEdit}
                onChange={(value) => { setEditDraft(value); setEditError(false) }}
                onSave={() => saveEdit()}
              />
            ) : discussion.deleted ? (
              <DeletedNoteBody />
            ) : (
              <NoteBody body={discussion.body} />
            )}
            {discussion.replies.length > 0 ? (
              <div className={styles.replies}>
                {discussion.replies.map((reply) => {
                  const replyTarget = `reply:${reply.id}` as const
                  const canEditReply = Boolean(onEditNote) && reply.author.handle === currentUserHandle
                  const canDeleteReply = Boolean(onDeleteNote) && reply.author.handle === currentUserHandle
                  return (
                    <div key={reply.id}>
                      <div className={styles.replyHeader}>
                        <p className={styles.replyAuthorName}>{reply.author.name}</p>
                        <p className={styles.authorMeta}>{reply.author.handle} · {reply.createdAt}{reply.edited ? ' · 編集済み' : ''}</p>
                        <div className={styles.spacer} />
                        {canEditReply ? (
                          <IconButton label="返信を編集" onClick={() => beginEdit(replyTarget, reply.body)}>
                            <EditOutlinedIcon className={styles.replyActionIcon} />
                          </IconButton>
                        ) : null}
                        {canDeleteReply ? (
                          <IconButton label="返信を削除" onClick={() => setDeleteTarget(replyTarget)}>
                            <DeleteOutlineOutlinedIcon className={styles.replyActionIcon} />
                          </IconButton>
                        ) : null}
                      </div>
                      {editingTarget === replyTarget ? (
                        <NoteEditor
                          error={editError}
                          label="返信を編集"
                          value={editDraft}
                          onCancel={cancelEdit}
                          onChange={(value) => { setEditDraft(value); setEditError(false) }}
                          onSave={() => saveEdit(reply.id)}
                        />
                      ) : (
                        <NoteBody body={reply.body} />
                      )}
                    </div>
                  )
                })}
              </div>
            ) : null}
            <hr className={`${hairline('top')} ${styles.divider}`} />
            <div className={styles.cardActions}>
              <Button aria-label={`${discussion.author.name}の議論に返信`} onClick={() => onReply(discussion.id)} compact icon={<ReplyOutlinedIcon />}>
                返信
              </Button>
              {isThread ? (
                <Button aria-label={isResolved ? '議論を再開' : '議論を解決'} onClick={() => onToggleResolved(discussion.id)} compact icon={isResolved ? <UndoOutlinedIcon /> : <CheckCircleOutlineOutlinedIcon />}>
                  {isResolved ? '再開' : '解決'}
                </Button>
              ) : null}
            </div>
          </div>
        </MockCollapse>
      </div>
      <Dialog size="fit" onOpenChange={() => setDeleteTarget(undefined)} open={Boolean(deleteTarget)}>
        <DialogTitle>コメントを削除しますか？</DialogTitle>
        <DialogBody>
          <p className={styles.deleteMessage}>
            このコメントを削除します。この操作はモック内でのみ反映されます。
            {deleteTarget === 'root' && discussion.replies.length > 0 ? ' 既存の返信は残ります。' : ''}
          </p>
        </DialogBody>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(undefined)}>キャンセル</Button>
          <Button kind="primary" danger onClick={confirmDelete}>削除を確定</Button>
        </DialogActions>
      </Dialog>
    </article>
  )
}

function NoteBody({ body }: { body: string }) {
  return (
    <div className={styles.noteBody}>
      <MockMarkdown body={body} />
    </div>
  )
}

function DeletedNoteBody() {
  return <p className={styles.deletedNote}>コメントは削除されました</p>
}

function NoteEditor({
  label,
  value,
  error,
  onChange,
  onCancel,
  onSave,
}: {
  label: string
  value: string
  error: boolean
  onChange: (value: string) => void
  onCancel: () => void
  onSave: () => void
}) {
  return (
    <div className={styles.editor}>
      <Field invalid={error}><FieldLabel>{label}</FieldLabel><TextArea autoFocus fill minRows={2} onChange={(event) => onChange(event.target.value)} value={value} /><FieldError>コメントを入力してください</FieldError></Field>
      <div className={styles.editorActions}>
        <Button aria-label="編集をキャンセル" onClick={onCancel} compact>キャンセル</Button>
        <Button aria-label="編集を保存" disabled={!value.trim()} onClick={onSave} kind="primary" compact>保存</Button>
      </div>
    </div>
  )
}

function getPositionLabel(position: MockCommentPosition | undefined, file: string | undefined, line: number | undefined) {
  if (position) {
    const lineLabel = position.line === undefined
      ? ''
      : position.endLine && position.endLine !== position.line
        ? `:${position.line}-${position.endLine}`
        : `:${position.line}`
    const scopeLabel = position.scope === 'commit' ? 'コミット' : 'MR全体'
    return `${position.path}${lineLabel} · ${position.line === undefined ? 'ファイル全体' : position.side === 'old' ? '変更前' : '変更後'} · ${position.sha} · ${scopeLabel}`
  }
  if (file) return `${file}${line === undefined ? '' : `:${line}`}`
  return undefined
}
