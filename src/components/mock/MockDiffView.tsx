import AddCommentOutlinedIcon from '../../ui/icons/AddCommentOutlined'
import CheckCircleOutlineOutlinedIcon from '../../ui/icons/CheckCircleOutlineOutlined'
import CommentOutlinedIcon from '../../ui/icons/CommentOutlined'
import InsertDriveFileOutlinedIcon from '../../ui/icons/InsertDriveFileOutlined'
import KeyboardArrowRightOutlinedIcon from '../../ui/icons/KeyboardArrowRightOutlined'
import { Button } from '../../ui/Button'
import { Tag } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './MockDiffView.module.css'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import place from '../../ui/place.module.css'
import { useState } from 'react'

import type { MockChangedFile, MockDiscussion, MockDiffLine } from '../../mock/fixtures'
import type { MockCommentPosition } from '../../mock/reviewTypes'
import { hairline } from '../../ui/lines'

export type MockDiffDisplayMode = 'diff' | 'full'

interface MockDiffViewProps {
  files: MockChangedFile[]
  discussions: MockDiscussion[]
  selectedPath: string
  onSelectPath: (path: string) => void
  onOpenDiscussion: () => void
  displayMode: MockDiffDisplayMode
  onDisplayModeChange: (mode: MockDiffDisplayMode) => void
  contentVersionLabel?: string
  showDiscussionMarkers?: boolean
  onAddComment?: (position: MockCommentPosition) => void
  commentScope?: MockCommentPosition['scope']
}

function lineHasDiscussion(line: MockDiffLine, filePath: string, discussions: MockDiscussion[], sha: string, scope: MockCommentPosition['scope'], allowLegacyFallback: boolean) {
  const side = line.kind === 'deletion' ? 'old' : 'new'
  const lineNumber = side === 'old' ? line.oldLine : line.newLine
  if (lineNumber === undefined) return false

  const positionedMatch = discussions.some((discussion) => {
    const position = discussion.position
    return position?.path === filePath
      && position.side === side
      && position.line === lineNumber
      && position.sha === sha
      && position.scope === scope
  })
  if (positionedMatch) return true

  // Older fixtures only have file/line. Keep those markers for the overall
  // diff while never treating them as a match for a commit snapshot.
  return allowLegacyFallback && discussions.some((discussion) => !discussion.position && discussion.file === filePath && discussion.line === lineNumber)
}

function FileReviewFooter({ viewed, onToggleViewed }: { viewed: boolean; onToggleViewed: () => void }) {
  return (
    <div className={styles.footer}>
      <CheckCircleOutlineOutlinedIcon className={styles.viewedMark} data-viewed={viewed ? 'true' : undefined} />
      <p className={styles.mutedText}>{viewed ? 'このファイルを確認済みにしました' : '確認したファイルを記録できます'}</p>
      <div className={styles.footerSpacer} />
      <Button aria-label={viewed ? 'ファイルの確認済みを解除' : 'ファイルを確認済みにする'} onClick={onToggleViewed} compact>
        {viewed ? '解除' : '確認済み'}
      </Button>
    </div>
  )
}

function lineCommentPosition(file: MockChangedFile, line: MockDiffLine, sha: string, scope: MockCommentPosition['scope']): MockCommentPosition | undefined {
  const side = line.kind === 'deletion' ? 'old' : 'new'
  const lineNumber = side === 'old' ? line.oldLine : line.newLine
  if (lineNumber === undefined) return undefined
  return { path: file.path, side, line: lineNumber, sha, scope }
}

function AddLineCommentButton({ line, onAddComment, sideLabel }: { line: number; onAddComment: () => void; sideLabel: string }) {
  return (
    <div className={`line-comment-action ${styles.commentAction}`}>
    <IconButton
      label={`${sideLabel}${line}行目にコメント`}
      compact
      onClick={onAddComment}
      title={`${sideLabel}${line}行目にコメント`}
      tone="primary"
    >
      <CommentOutlinedIcon fontSize="inherit" className={styles.commentIcon} />
    </IconButton>
    </div>
  )
}

function DiffLines({ file, discussions, onOpenDiscussion, showDiscussionMarkers, onAddComment, commentSha, commentScope }: { file: MockChangedFile; discussions: MockDiscussion[]; onOpenDiscussion: () => void; showDiscussionMarkers: boolean; onAddComment?: (position: MockCommentPosition) => void; commentSha: string; commentScope: MockCommentPosition['scope'] }) {
  return (
    <div className={styles.lines}>
      {file.lines.map((line, index) => {
        const hasDiscussion = showDiscussionMarkers && lineHasDiscussion(line, file.path, discussions, commentSha, commentScope, commentScope === 'overall')
        const commentPosition = lineCommentPosition(file, line, commentSha, commentScope)
        const commentLine = commentPosition?.line
        return (
          <div key={`${file.path}-${index}`} className={styles.diffLine} data-kind={line.kind}>
            <span className={styles.oldLineGutter}>
              <span className={styles.lineNumber}>
                {line.oldLine ?? ''}
              </span>
              {onAddComment && commentPosition?.side === 'old' && commentLine !== undefined ? (
                <AddLineCommentButton
                  line={commentLine}
                  onAddComment={() => onAddComment(commentPosition)}
                  sideLabel="旧"
                />
              ) : null}
            </span>
            <span className={styles.newLineGutter}>
              <span className={styles.lineNumber}>
                {line.newLine ?? ''}
              </span>
              {onAddComment && commentPosition?.side === 'new' && commentLine !== undefined ? (
                <AddLineCommentButton
                  line={commentLine}
                  onAddComment={() => onAddComment(commentPosition)}
                  sideLabel="新"
                />
              ) : null}
            </span>
            <span className={styles.codeCell}>
              <code className={styles.diffCode} data-kind={line.kind}>
                {line.kind === 'addition' ? '+' : line.kind === 'deletion' ? '−' : ' '}{line.code || ' '}
              </code>
            </span>
            <div className={styles.markerCell}>
              {hasDiscussion ? (
                <IconButton
                  compact
                  label={`${line.newLine ?? line.oldLine}行目の議論を開く`}
                  onClick={onOpenDiscussion}
                  tone="primary"
                >
                  <AddCommentOutlinedIcon fontSize="inherit" className={styles.commentIcon} />
                </IconButton>
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function FullFileContent({ file, onAddComment, commentSha, commentScope }: { file: MockChangedFile; onAddComment?: (position: MockCommentPosition) => void; commentSha: string; commentScope: MockCommentPosition['scope'] }) {
  if (file.fullContent === undefined) {
    return (
      <div className={styles.emptyState}>
        <h4 className={styles.emptyTitle}>ファイル全体の内容は未取得です</h4>
        <p className={styles.mutedText}>差分表示は利用できます。全体表示用の内容を取得すると、ここに変更後のファイルを表示します。</p>
      </div>
    )
  }

  if (file.fullContent.length === 0) {
    return (
      <div className={styles.emptyState}>
        <h4 className={styles.emptyTitle}>このファイルは空です</h4>
        <p className={styles.mutedText}>変更後のファイルに表示する行はありません。</p>
      </div>
    )
  }

  const lines = file.fullContent.split(/\r?\n/)
  return (
    <div className={styles.lines}>
      {lines.map((line, index) => (
        <div key={`${file.path}-full-${index}`} className={styles.fullLine}>
          <span className={styles.newLineGutter}>
            <span className={styles.fullLineNumber}>
              {index + 1}
            </span>
            {onAddComment ? (
              <AddLineCommentButton
                line={index + 1}
                onAddComment={() => onAddComment({ path: file.path, side: 'new', line: index + 1, sha: commentSha, scope: commentScope })}
                sideLabel="新"
              />
            ) : null}
          </span>
          <span className={styles.codeCell}>
            <code className={styles.fullCode}>
              {line || ' '}
            </code>
          </span>
        </div>
      ))}
    </div>
  )
}

export function MockDiffView({ files, discussions, selectedPath, onSelectPath, onOpenDiscussion, displayMode, onDisplayModeChange, contentVersionLabel = 'MRの最新状態', showDiscussionMarkers = true, onAddComment, commentScope = 'overall' }: MockDiffViewProps) {
  const [viewedPaths, setViewedPaths] = useState<string[]>([])
  const selectedFile = files.find((file) => file.path === selectedPath) ?? files[0]
  if (!selectedFile) return null
  const viewed = viewedPaths.includes(selectedFile.path)
  const fullContentSummary = selectedFile.fullContent === undefined
    ? '内容未取得'
    : selectedFile.fullContent.length === 0
      ? '空ファイル'
      : `${selectedFile.fullContent.split(/\r?\n/).length}行`

  return (
    <div className={styles.layout}>
      <div className={styles.fileTree}>
        <div className={styles.fileTreeHeader}>
          <p className={styles.fileTreeTitle}>
            変更ファイル
          </p>
          <p className={styles.caption}>{files.length}</p>
        </div>
        <hr className={`${hairline('top')} ${styles.divider}`} />
        <ul className={styles.fileList}>
          {files.map((file) => (
            <Pressable
              key={file.path}
              aria-current={file.path === selectedFile.path ? 'true' : undefined}
              aria-label={`変更ファイル ${file.path}`}
              className={`${navItem} ${styles.file}`}
              data-selected={file.path === selectedFile.path ? 'true' : undefined}
              onClick={() => onSelectPath(file.path)}
            >
              <InsertDriveFileOutlinedIcon className={styles.fileIcon} />
              <div className={styles.fileText}>
                <span className={styles.fileName}>{file.path.split('/').pop()}</span>
                <p className={styles.fileStats}>{`${file.additions}追加 · ${file.deletions}削除`}</p>
              </div>
              <KeyboardArrowRightOutlinedIcon className={styles.fileChevron} />
            </Pressable>
          ))}
        </ul>
      </div>

      <div className={styles.contentPane}>
        <div className={styles.fileHeader}>
          <h3 className={styles.filePath}>
            {selectedFile.path}
          </h3>
          <div className={styles.changeCounts}>
            <Tag label={`+${selectedFile.additions}`} tone="success" />
            <Tag label={`−${selectedFile.deletions}`} tone="error" />
          </div>
          <div className={styles.headerSpacer} />
          <IconButton label="このファイルにコメント" onClick={() => onAddComment?.({ path: selectedFile.path, side: 'new', sha: contentVersionLabel, scope: commentScope })} title="このファイルにコメント" tone="primary">
            <AddCommentOutlinedIcon className={styles.fileCommentIcon} />
          </IconButton>
          <ToggleGroup className={place.noShrink} dense label="ファイルの表示範囲" onValueChange={onDisplayModeChange} value={displayMode}>
            <ToggleGroupItem value="diff">差分</ToggleGroupItem>
            <ToggleGroupItem value="full">ファイル全体</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {displayMode === 'full' ? (
          <div className={styles.fullViewBar}>
            <p className={styles.versionLabel}>変更後 · {contentVersionLabel} · {fullContentSummary}</p>
            <p className={styles.caption}>{showDiscussionMarkers ? '行コメントは差分で表示' : '行コメントはMR全体の差分で表示'}</p>
          </div>
        ) : (
          <p className={styles.diffNote}>
            {showDiscussionMarkers ? '差分の抜粋（サンプル）' : 'コミット差分 · 行コメントはMR全体で表示'}
          </p>
        )}
        <div className={styles.contentScroll}>
          {displayMode === 'full' ? (
            <FullFileContent commentScope={commentScope} commentSha={contentVersionLabel} file={selectedFile} onAddComment={onAddComment} />
          ) : (
            <DiffLines commentScope={commentScope} commentSha={contentVersionLabel} discussions={discussions} file={selectedFile} onAddComment={onAddComment} onOpenDiscussion={onOpenDiscussion} showDiscussionMarkers={showDiscussionMarkers} />
          )}
          <FileReviewFooter onToggleViewed={() => setViewedPaths((current) => viewed ? current.filter((path) => path !== selectedFile.path) : [...current, selectedFile.path])} viewed={viewed} />
        </div>
      </div>
    </div>
  )
}
