import DeleteOutlineOutlinedIcon from '../../ui/icons/DeleteOutlineOutlined'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import HistoryOutlinedIcon from '../../ui/icons/HistoryOutlined'
import SendOutlinedIcon from '../../ui/icons/SendOutlined'
import { Button } from '../../ui/Button'
import place from '../../ui/place.module.css'
import { Checkbox } from '../../ui/Checkbox'
import { Tag } from '../../ui/Tag'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { IconButton } from '../../ui/IconButton'
import { Field, FieldLabel } from '../../ui/Field'
import { TextArea } from '../../ui/TextArea'
import { useState } from 'react'

import type { MockPendingComment } from '../../mock/reviewTypes'
import { MockMarkdown } from './MockMarkdown'
import styles from './MockPendingReview.module.css'
import { hairline, panelFrame } from '../../ui/lines'

export interface MockPendingReviewProps {
  pending: MockPendingComment[]
  onEdit: (id: string, body: string) => void
  onDelete: (id: string) => void
  onDiscard: () => void
  onPublish: (summary: string, approve: boolean) => void
}

function positionLabel(position: MockPendingComment['position']) {
  if (!position) return undefined
  const line = position.line === undefined
    ? 'ファイル全体'
    : position.endLine && position.endLine !== position.line ? `${position.line}–${position.endLine}` : position.line
  const side = position.side === 'new' ? '変更後' : '変更前'
  return `${position.path}:${line} · ${side} · ${position.sha.slice(0, 8)}`
}

function targetLabel(item: MockPendingComment) {
  if (item.position) return positionLabel(item.position)
  if (item.replyTo) return `返信: ${item.replyAuthor ?? item.replyTo}`
  return 'MR全体へのコメント'
}

export function MockPendingReview({ pending, onEdit, onDelete, onDiscard, onPublish }: MockPendingReviewProps) {
  const [open, setOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [editingId, setEditingId] = useState<string>()
  const [editingBody, setEditingBody] = useState('')
  const [summary, setSummary] = useState('')
  const [approve, setApprove] = useState(false)

  const startEdit = (item: MockPendingComment) => {
    setEditingId(item.id)
    setEditingBody(item.body)
  }

  const saveEdit = () => {
    if (!editingId || !editingBody.trim()) return
    onEdit(editingId, editingBody)
    setEditingId(undefined)
  }

  const deletePending = (id: string) => {
    if (editingId === id) {
      setEditingId(undefined)
      setEditingBody('')
    }
    onDelete(id)
  }

  const closeDialog = () => {
    setOpen(false)
    setEditingId(undefined)
  }

  const publish = () => {
    onPublish(summary.trim(), approve)
    setSummary('')
    setApprove(false)
    closeDialog()
  }

  const discard = () => {
    onDiscard()
    setSummary('')
    setApprove(false)
    setEditingId(undefined)
    setEditingBody('')
    setDiscardOpen(false)
    closeDialog()
  }

  return (
    <>
      <Button aria-label={`レビューを送信 (${pending.length})`} disabled={!pending.length} onClick={() => setOpen(true)} kind="primary" compact icon={<HistoryOutlinedIcon />}>
        レビューを送信 ({pending.length})
      </Button>

      <Dialog onOpenChange={closeDialog} open={open}>
        <DialogTitle>レビューを送信 ({pending.length})</DialogTitle>
        <DialogBody dividers>
          <div className={styles.dialogContent}>
            <p className={styles.intro}>
              保留中のコメントをまとめて確認してから送信するモックです。GitLabへは送信されません。
            </p>
            {pending.map((item, index) => {
              const target = targetLabel(item) ?? 'MR全体へのコメント'
              return (
              <div key={item.id} className={`${panelFrame()} ${styles.pendingItem}`}>
                <div className={styles.itemBody}>
                  <div className={styles.itemHeader}>
                    <div className={styles.itemTarget}>
                      <Tag label={item.kind === 'thread' ? 'スレッド' : 'コメント'} />
                      <code className={styles.target} title={target}>
                        {target}
                      </code>
                    </div>
                    <div className={styles.itemActions}>
                      <IconButton label={`未公開コメント${index + 1}（${target}）を編集`} onClick={() => startEdit(item)} title={`${target}を編集`}><EditOutlinedIcon className={styles.actionIcon} /></IconButton>
                      <IconButton label={`未公開コメント${index + 1}（${target}）を削除`} onClick={() => deletePending(item.id)} title={`${target}を削除`}><DeleteOutlineOutlinedIcon className={styles.actionIcon} /></IconButton>
                    </div>
                  </div>
                  {item.resolution ? <p className={styles.resolution} data-resolved={item.resolution === 'resolved' ? 'true' : undefined}>{item.resolution === 'resolved' ? '投稿時に解決' : '投稿時に再開'}</p> : null}
                  {editingId === item.id ? (
                    <div className={styles.editForm}>
                      <Field><FieldLabel>コメントを編集</FieldLabel><TextArea autoFocus fill minRows={2} onChange={(event) => setEditingBody(event.target.value)} value={editingBody} /></Field>
                      <div className={styles.editActions}>
                        <Button onClick={() => setEditingId(undefined)} compact>キャンセル</Button>
                        <Button disabled={!editingBody.trim()} onClick={saveEdit} kind="secondary" compact>保存</Button>
                      </div>
                    </div>
                  ) : <MockMarkdown body={item.body} />}
                </div>
              </div>
              )
            })}
            <hr className={`${hairline('top')} ${styles.divider}`} />
            <Field><FieldLabel>レビュー概要（任意）</FieldLabel><TextArea fill minRows={2} onChange={(event) => setSummary(event.target.value)} placeholder="今回のレビューについて一言…" value={summary} /></Field>
            <Checkbox checked={approve} label="このレビューを承認として送信" onCheckedChange={setApprove} />
          </div>
        </DialogBody>
        <DialogActions>
          <Button compact danger onClick={() => setDiscardOpen(true)}>レビューを破棄</Button>
          <Button className={place.pushEnd} compact onClick={closeDialog}>戻る</Button>
          <Button disabled={!pending.length || Boolean(editingId)} onClick={publish} kind="primary" compact icon={<SendOutlinedIcon />}>レビューを送信シミュレーション</Button>
        </DialogActions>
      </Dialog>

      <Dialog size="xs" onOpenChange={() => setDiscardOpen(false)} open={discardOpen}>
        <DialogTitle>レビューを破棄しますか？</DialogTitle>
        <DialogBody>
          <p className={styles.discardMessage}>保留中のコメント {pending.length}件とレビュー概要を破棄します。この操作はモック内でのみ行われます。</p>
        </DialogBody>
        <DialogActions>
          <Button onClick={() => setDiscardOpen(false)}>キャンセル</Button>
          <Button kind="primary" danger onClick={discard}>破棄する</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
