import type { EditorSession } from '../../components/editorSelection'
import AddCommentRoundedIcon from '../../ui/icons/AddCommentRounded'
import AttachFileRoundedIcon from '../../ui/icons/AttachFileRounded'
import DifferenceOutlinedIcon from '../../ui/icons/DifferenceOutlined'
import SendRoundedIcon from '../../ui/icons/SendRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Checkbox } from '../../ui/Checkbox'
import { TargetChip } from '../../ui/Tag'
import { Hint, ItemTitle } from '../../ui/Text'
import { FileButton } from '../../ui/FileButton'
import { Tooltip } from '../../ui/Tooltip'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type RefObject } from 'react'

import { useClickElsewhere } from '../../app/commands/useCommands'

import { type MarkdownEditorHandle, type MarkdownEditorKeyEvent } from '../../components/MarkdownEditor'
import { useAttachmentPaste } from './useAttachmentPaste'
import { BufferedEditor } from '../../components/BufferedEditor'
import type { MentionRange } from '../../lib/mentionRanges'
import type { GitLabUser, Position } from '../../types/gitlab'
import { Surface } from '../../ui/Surface'
import { positionLabel } from './diffLineThreads'
import styles from './ReviewComposer.module.css'
import { MAX_SUGGESTION_LINES_ABOVE, suggestionBlock } from './suggestions'
import { TemplateMenu } from './TemplateMenu'
import { useMentionSuggestions } from './useMentionSuggestions'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { useAction } from '../../components/useAction'

interface ReviewComposerProps {
  editorSession?: EditorSession
  /** Lets the screen put the caret in the input, such as after moving text into it. */
  focusRef?: Ref<{ focus: () => void }>
  attachmentTargetKey?: string
  disabled?: boolean
  enableMentions?: boolean
  /** People of the MR, offered as soon as `@` is typed and ahead of other users. */
  mentionParticipants?: GitLabUser[]
  mentionRanges?: MentionRange[]
  pending?: boolean
  replyAuthor?: string
  replyDiscussionId?: string
  targetPosition?: Position
  /** Opened under a diff line: it closes (keeping the text) instead of only dropping the line. */
  inlineTarget?: boolean
  /** The element around the composer and the controls that belong to it; a click elsewhere closes the composer. */
  wholeRef?: RefObject<HTMLElement | null>
  /** The text could not be kept, so a click elsewhere leaves it in view. */
  unsaved?: boolean
  onCancelReply: () => void
  onClearPosition: () => void
  onChange: (body: string) => void
  /** Removes the posted text from an input whose text can change while it is being sent; without it the input is emptied. */
  onSent?: (body: string) => void
  onSaveDraft: (body: string, position?: Position) => Promise<boolean>
  onSubmitComment: (body: string, thread: boolean, position?: Position) => Promise<boolean>
  onUploadAttachment?: (file: File) => Promise<string | null>
  /** Keeps a link whose upload finished after this editor was closed or retargeted. */
  onDetachedAttachment?: (markdown: string) => void
  /**
   * Reads the current text of the commented lines, which 「提案を挿入」 starts
   * a suggestion from; null when the lines allow no suggestion (a comment
   * ending on a removed line). Without it the button is not shown.
   */
  suggestionLines?: (() => string[] | null) | null
  /** The project whose comment templates are offered; without it the button is not shown. */
  templateProjectPath?: string
  value: string
}

export function ReviewComposer({
  attachmentTargetKey,
  editorSession,
  focusRef,
  disabled = false,
  enableMentions = false,
  inlineTarget = false,
  mentionParticipants = EMPTY_USERS,
  mentionRanges,
  onCancelReply,
  onChange,
  onClearPosition,
  onSaveDraft,
  onSent,
  onSubmitComment,
  onUploadAttachment,
  onDetachedAttachment,
  pending = false,
  replyAuthor,
  replyDiscussionId,
  suggestionLines,
  targetPosition,
  templateProjectPath,
  unsaved = false,
  value,
  wholeRef,
}: ReviewComposerProps) {
  const t = useT()
  const [thread, setThread] = useState(false)
  const { busy: submitting, run, isBusy: isSubmitting } = useAction()
  const [suggestionError, setSuggestionError] = useState<string | null>(null)
  const editorRef = useRef<MarkdownEditorHandle | null>(null)
  useImperativeHandle(focusRef, () => ({ focus: () => editorRef.current?.focus() }), [])
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const fallbackTargetKey = JSON.stringify({ discussionId: replyDiscussionId ?? '', position: targetPosition ?? null })
  const currentTargetKey: unknown = attachmentTargetKey ?? onUploadAttachment ?? fallbackTargetKey
  const { status: attachmentStatus, uploading, onPasteImage, isUploading } = useAttachmentPaste(editorRef,
    disabled || pending || submitting ? undefined : onUploadAttachment, onDetachedAttachment, currentTargetKey, true)
  const uploadAttachment = (file: File) => { if (!isSubmitting()) onPasteImage?.(file) }
  const updateValue = (nextValue: string) => {
    valueRef.current = nextValue
    onChangeRef.current(nextValue)
  }

  useLayoutEffect(() => {
    valueRef.current = value
    onChangeRef.current = onChange
  }, [onChange, value])

  const submit = async (submitKind: 'comment' | 'draft') => {
    const trimmed = valueRef.current.trim()
    if (!trimmed || pending || disabled || isSubmitting() || isUploading()) return
    return await run(async () => {
      const success = submitKind === 'draft'
        ? await onSaveDraft(trimmed, targetPosition)
        : await onSubmitComment(trimmed, thread || Boolean(replyDiscussionId), targetPosition)
      if (!success) return
      if (onSent) onSent(trimmed)
      else updateValue('')
    })
  }
  const controlsDisabled = disabled || (pending && !uploading) || submitting
  const targetControlsDisabled = controlsDisabled || uploading
  const closable = Boolean(replyDiscussionId || inlineTarget) && !targetControlsDisabled
  const { containerRef: mentionContainerRef, editorProps: mentionEditorProps, handleKeyDown: handleMentionKeyDown, popup: mentionPopup } = useMentionSuggestions({ dismiss: () => { if (closable && !isUploading()) close() }, disabled: controlsDisabled, editorRef, enabled: enableMentions, mentionRanges, participants: mentionParticipants, value })

  const handleKeyDown = (event: MarkdownEditorKeyEvent) => {
    if (handleMentionKeyDown(event)) return true
    if (event.key !== 'Enter' || !event.ctrlKey) return false
    event.preventDefault()
    void submit(event.shiftKey ? 'comment' : 'draft')
    return true
  }

  const close = () => {
    editorSession?.close()
    if (replyDiscussionId) onCancelReply()
    else onClearPosition()
  }
  const rootRef = useRef<HTMLElement | null>(null)
  // The 「+」 of a line moves an open line comment there with its text, so it does not close it first.
  useClickElsewhere(wholeRef ?? rootRef, () => { if (!isUploading()) close() }, { except: inlineTarget ? LINE_ACTION : undefined, when: closable && !unsaved })
  const targetLabel = targetPosition ? positionLabel(targetPosition, t) : ''
  const suggestionHint = suggestionLines === null ? t('review.composer.suggestion.unavailable') : t('review.composer.suggestion.hint')
  const insertSuggestion = () => {
    const lines = suggestionLines?.()
    if (!lines) { setSuggestionError(t('review.composer.suggestion.unreadable')); return }
    if (lines.length - 1 > MAX_SUGGESTION_LINES_ABOVE) { setSuggestionError(t('review.composer.suggestion.tooMany', { count: MAX_SUGGESTION_LINES_ABOVE })); return }
    setSuggestionError(null)
    editorRef.current?.insertBlock(suggestionBlock(lines))
  }
  return (
    // A reply opens in place of the thread's reply field, so it has no frame or heading of its own.
    <Surface renderAs="section" outline={!replyDiscussionId ? 'panel' : undefined} aria-label={t('review.composer.label')} className={replyDiscussionId ? styles.reply : styles.composer} data-composer="" ref={(element: HTMLElement | null) => { rootRef.current = element; mentionContainerRef(element) }}>
      <div className={styles.body}>
        {replyDiscussionId ? null : <Row className={styles.heading} gap={4}>
          <ItemTitle size="sm">{inlineTarget ? t('review.composer.commentOn', { target: targetLabel }) : t('review.composer.addComment')}</ItemTitle>
          {targetPosition && !inlineTarget ? <TargetChip disabled={targetControlsDisabled} onRemove={() => { if (!isUploading()) onClearPosition() }} removeLabel={t('review.composer.clearTarget')}>{targetLabel}</TargetChip> : null}
        </Row>}
        <BufferedEditor
          {...mentionEditorProps}
          requestFocus={Boolean(replyDiscussionId) || inlineTarget}
          disabled={controlsDisabled}
          label={t('review.composer.body')}
          onChange={updateValue}
          onKeyDown={handleKeyDown}
          onPasteImage={onUploadAttachment ? (file) => { void uploadAttachment(file) } : undefined}
          placeholder={replyAuthor ? t('review.composer.replyTo', { author: replyAuthor }) : t('review.composer.placeholder')}
          ref={editorRef}
          key={attachmentTargetKey ?? fallbackTargetKey}
          editorSession={editorSession}
          toolbarEnd={onUploadAttachment || suggestionLines !== undefined || templateProjectPath ? <>
            {templateProjectPath ? <TemplateMenu disabled={controlsDisabled} onInsert={(content) => editorRef.current?.insertBlock(content)} query={{ kind: 'commentTemplates', projectPath: templateProjectPath }} /> : null}
            {suggestionLines !== undefined ? (
              <Tooltip content={suggestionHint}>
                <span>
                  <Button disabled={controlsDisabled || !suggestionLines} onClick={insertSuggestion} icon={<DifferenceOutlinedIcon />}>{t('review.composer.suggestion.insert')}</Button>
                </span>
              </Tooltip>
            ) : null}
            {onUploadAttachment ? (
              <FileButton
                disabled={targetControlsDisabled}
                inputLabel={t('review.composer.attach.input')}
                label={uploading ? t('review.composer.attach.uploading') : t('review.composer.attach.button')}
                onSelect={uploadAttachment}
                tooltip={t('review.composer.attach.tooltip')}
              >
                <AttachFileRoundedIcon />
              </FileButton>
            ) : null}
          </> : null}
          value={value}
        />
        {attachmentStatus}
        {suggestionError ? <Alert onClose={() => setSuggestionError(null)} tone="warning">{suggestionError}</Alert> : null}
        {mentionPopup}
        <Row className={styles.footer} gap={8}>
          <Row className={styles.options} gap={8}>
            {/* Line comments always start a resolvable thread. */}
            {!replyDiscussionId && !targetPosition ? <Checkbox checked={thread} className={styles.threadOption} disabled={controlsDisabled} onCheckedChange={setThread}>{t('review.composer.thread')}</Checkbox> : null}
            {uploading ? null : <Hint as="span">{t('review.composer.shortcuts')}</Hint>}
          </Row>
          <Row className={styles.actions} gap={8}>
            {replyDiscussionId || inlineTarget ? <Tooltip content={t('review.composer.closeTooltip')}><span><Button disabled={targetControlsDisabled} onClick={() => { if (!isUploading()) close() }}>{t('review.composer.close')}</Button></span></Tooltip> : null}
            {/* GitLab's two actions: keep it in the pending review, or publish it now. Publishing is the primary one. */}
            <Tooltip content={t('review.composer.addToReviewTooltip')}><span><Button disabled={targetControlsDisabled || !value.trim()} onClick={() => void submit('draft')} icon={<AddCommentRoundedIcon />} variant="outline">{t('review.composer.addToReview')}</Button></span></Tooltip>
            <Tooltip content={t('review.composer.postNowTooltip')}><span><Button disabled={targetControlsDisabled || !value.trim()} onClick={() => void submit('comment')} icon={<SendRoundedIcon />} variant="solid">
              {uploading ? t('review.composer.attach.uploading') : pending || submitting ? t('review.composer.sending') : replyDiscussionId ? t('review.composer.reply') : t('review.composer.post')}
            </Button></span></Tooltip>
          </Row>
        </Row>
      </div>
    </Surface>
  )
}

const EMPTY_USERS: GitLabUser[] = []
const LINE_ACTION = '[data-line-action]'
