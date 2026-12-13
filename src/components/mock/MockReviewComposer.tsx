import AddCommentOutlinedIcon from '../../ui/icons/AddCommentOutlined'
import CheckOutlinedIcon from '../../ui/icons/CheckOutlined'
import CloseOutlinedIcon from '../../ui/icons/CloseOutlined'
import CodeOutlinedIcon from '../../ui/icons/CodeOutlined'
import FormatBoldOutlinedIcon from '../../ui/icons/FormatBoldOutlined'
import FormatListBulletedOutlinedIcon from '../../ui/icons/FormatListBulletedOutlined'
import FormatQuoteOutlinedIcon from '../../ui/icons/FormatQuoteOutlined'
import PreviewOutlinedIcon from '../../ui/icons/PreviewOutlined'
import SendOutlinedIcon from '../../ui/icons/SendOutlined'
import { Button } from '../../ui/Button'
import { Checkbox } from '../../ui/Checkbox'
import { Tab, Tabs } from '../../ui/Tabs'
import { Field, FieldLabel } from '../../ui/Field'
import { TextArea } from '../../ui/TextArea'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import type { MockCommentOptions, MockCommentPosition } from '../../mock/reviewTypes'
import { MockMarkdown } from './MockMarkdown'
import styles from './MockReviewComposer.module.css'
import { hairline, panelFrame } from '../../ui/lines'

export interface MockReviewComposerProps {
  draft: string
  replyTarget?: string
  onCancelReply: () => void
  onChange: (value: string) => void
  onSaveDraft: () => void
  onSubmit: (options?: MockCommentOptions) => void
  onAddToReview?: (options?: MockCommentOptions) => void
  reviewCount?: number
  position?: MockCommentPosition
  onCancelPosition?: () => void
  replyResolved?: boolean
  canResolveReply?: boolean
}

type ComposerTab = 'edit' | 'preview'
type NewCommentKind = 'comment' | 'thread'

function positionLabel(position: MockCommentPosition) {
  const line = position.line === undefined
    ? 'ファイル全体'
    : position.endLine && position.endLine !== position.line ? `${position.line}–${position.endLine}` : position.line
  const side = position.side === 'new' ? '変更後' : '変更前'
  return `${position.path}:${line} · ${side} · ${position.sha.slice(0, 8)}`
}

function buildOptions({
  isThread,
  replyTarget,
  position,
  resolution,
}: {
  isThread: boolean
  replyTarget?: string
  position?: MockCommentPosition
  resolution?: 'open' | 'resolved'
}): MockCommentOptions {
  return {
    kind: replyTarget || position || isThread ? 'thread' : 'comment',
    ...(resolution ? { resolution } : {}),
  }
}

export function MockReviewComposer({
  draft,
  replyTarget,
  onCancelReply,
  onChange,
  onSaveDraft,
  onSubmit,
  onAddToReview,
  reviewCount = 0,
  position,
  onCancelPosition,
  replyResolved = false,
  canResolveReply = false,
}: MockReviewComposerProps) {
  const [saved, setSaved] = useState(false)
  const [activeTab, setActiveTab] = useState<ComposerTab>('edit')
  const [newCommentKind, setNewCommentKind] = useState<NewCommentKind>('comment')
  const [resolveReply, setResolveReply] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const isReply = Boolean(replyTarget)
  const isPositioned = Boolean(position)
  const isThread = isReply || isPositioned || newCommentKind === 'thread'
  const canQueue = Boolean(onAddToReview)
  const resolution = isReply && canResolveReply && resolveReply ? (replyResolved ? 'open' : 'resolved') : undefined

  useEffect(() => {
    if (!replyTarget && !position) return
    inputRef.current?.focus()
    inputRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }, [position, replyTarget])

  const updateDraft = (value: string) => {
    setSaved(false)
    onChange(value)
  }

  const handleSave = () => {
    onSaveDraft()
    setSaved(true)
  }

  const submit = (queue: boolean) => {
    const options = buildOptions({ isThread, position, replyTarget, resolution })
    if (queue && onAddToReview) {
      onAddToReview(options)
      setActiveTab('edit')
      setResolveReply(false)
      setSaved(false)
      return
    }
    onSubmit(options)
    setActiveTab('edit')
    setResolveReply(false)
    setSaved(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!draft.trim() || !event.ctrlKey || event.key !== 'Enter') return
    event.preventDefault()
    if (event.shiftKey) {
      submit(false)
      return
    }
    if (onAddToReview) {
      submit(true)
      return
    }
    submit(false)
  }

  const insertMarkdown = (prefix: string, suffix = prefix, linePrefix = false) => {
    const element = inputRef.current
    const start = element?.selectionStart ?? draft.length
    const end = element?.selectionEnd ?? draft.length
    const selected = draft.slice(start, end)
    const replacement = linePrefix
      ? selected.split('\n').map((line) => `${prefix}${line}`).join('\n')
      : `${prefix}${selected || 'テキスト'}${suffix}`
    const nextDraft = `${draft.slice(0, start)}${replacement}${draft.slice(end)}`
    updateDraft(nextDraft)

    const nextStart = start + replacement.length
    window.requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(nextStart, nextStart)
    })
  }

  return (
    <section className={`${panelFrame()} ${styles.composer}`} aria-label="レビューコメント入力">
      <div className={styles.composerBody}>
        <div className={styles.header}>
          <div className={styles.headingGroup}>
            <AddCommentOutlinedIcon className={styles.headingIcon} />
            <p className={styles.heading}>
              {replyTarget ? `${replyTarget} に返信` : position ? (position.line === undefined ? 'ファイルコメント' : '行コメント') : 'レビューコメント'}
            </p>
            <p className={styles.draftNotice}>
              メモリ内の下書き · 実通信なし
            </p>
          </div>
          <div className={styles.headerActions}>
            {position && onCancelPosition ? (
              <Button aria-label="行コメントの位置を解除" onClick={onCancelPosition} compact icon={<CloseOutlinedIcon />}>
                位置を解除
              </Button>
            ) : null}
            {replyTarget ? (
              <Button aria-label="返信先を解除" onClick={onCancelReply} compact icon={<CloseOutlinedIcon />}>
                返信をやめる
              </Button>
            ) : null}
          </div>
        </div>

        {position ? (
          <div className={styles.positionRow}>
            <code className={styles.positionCode}>
              {positionLabel(position)}
            </code>
            <p className={styles.selectedLabel}>選択中</p>
          </div>
        ) : null}

        <div className={styles.toolbar}>
          <Tabs
            label="コメント編集モード"
            onValueChange={(value: ComposerTab) => setActiveTab(value)}
            value={activeTab}
          >
            <Tab icon={<CodeOutlinedIcon className={styles.toolbarIcon} />} label="編集" value="edit" />
            <Tab icon={<PreviewOutlinedIcon className={styles.toolbarIcon} />} label="プレビュー" value="preview" />
          </Tabs>
          {activeTab === 'edit' ? (
            <div className={styles.formatButtons}>
              <Button aria-label="太字を挿入" onClick={() => insertMarkdown('**')} compact icon={<FormatBoldOutlinedIcon className={styles.toolbarIcon} />}>太字</Button>
              <Button aria-label="コードを挿入" onClick={() => insertMarkdown('`')} compact>コード</Button>
              <Button aria-label="引用を挿入" onClick={() => insertMarkdown('> ', '', true)} compact icon={<FormatQuoteOutlinedIcon className={styles.toolbarIcon} />}>引用</Button>
              <Button aria-label="箇条書きを挿入" onClick={() => insertMarkdown('- ', '', true)} compact icon={<FormatListBulletedOutlinedIcon className={styles.toolbarIcon} />}>リスト</Button>
            </div>
          ) : null}
          {!isReply && !isPositioned ? (
            <ToggleGroup dense label="コメント種別" onValueChange={setNewCommentKind} value={newCommentKind}>
              <ToggleGroupItem label="通常コメント" value="comment">コメント</ToggleGroupItem>
              <ToggleGroupItem label="解決可能なスレッド" value="thread">スレッド</ToggleGroupItem>
            </ToggleGroup>
          ) : null}
        </div>

        {activeTab === 'edit' ? (
          <Field><FieldLabel>レビューコメント</FieldLabel><TextArea autoFocus={Boolean(replyTarget || position)} fill ref={inputRef} minRows={2} maxRows={5} onChange={(event) => updateDraft(event.target.value)} onKeyDown={handleKeyDown} placeholder={replyTarget ? 'この議論への返信を書く…' : position ? 'この行についてコメントを書く…' : '変更についてコメントを書く…'} value={draft} /></Field>
        ) : (
          <div className={`${panelFrame()} ${styles.previewBox}`}>
            {draft.trim() ? <MockMarkdown body={draft} /> : <p className={styles.emptyPreview}>プレビューする内容がありません。</p>}
          </div>
        )}

        {replyTarget && canResolveReply ? (
          <Checkbox checked={resolveReply} label={replyResolved ? '返信と同時に再開' : '返信と同時に解決'} onCheckedChange={setResolveReply} />
        ) : null}

        <hr className={`${hairline('top')} ${styles.divider}`} />
        <div className={styles.footer}>
          <p className={styles.shortcutHint}>
            {canQueue ? 'Ctrl + Enter でレビューに追加 · Ctrl + Shift + Enter で即時コメント' : 'Ctrl + Enter で投稿シミュレーション'}
          </p>
          <div className={styles.submitActions}>
            <Button aria-label="下書きを保存" onClick={handleSave} kind="secondary" compact icon={saved ? <CheckOutlinedIcon /> : undefined}>
              {saved ? '保存しました' : '下書き保存'}
            </Button>
            {canQueue ? (
              <Button aria-label={reviewCount ? 'レビューに追加' : 'レビューを開始'} disabled={!draft.trim()} onClick={() => submit(true)} kind="secondary" compact>
                {reviewCount ? 'レビューに追加' : 'レビューを開始'}
              </Button>
            ) : null}
            <Button aria-label="コメントを投稿シミュレーション" disabled={!draft.trim()} onClick={() => submit(false)} kind="primary" compact icon={<SendOutlinedIcon />}>
              今すぐコメント
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
