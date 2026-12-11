import { CountBadge } from '../../ui/CountBadge'
import { Tag, type TagTone } from '../../ui/Tag'
import { ToggleChip } from '../../ui/ToggleChip'
import ContentCopyRoundedIcon from '../../ui/icons/ContentCopyRounded'
import EditNoteRoundedIcon from '../../ui/icons/EditNoteRounded'
import MarkChatUnreadRoundedIcon from '../../ui/icons/MarkChatUnreadRounded'
import shared from './samples.module.css'
import styles from './Tags.section.module.css'

export const id = 'tags'
export const title = 'Tag, CountBadge and ToggleChip'
export const order = 40

/** The tones and states of Tag, CountBadge and ToggleChip. */
export function Samples() {
  const tones: TagTone[] = ['neutral', 'primary', 'success', 'warning', 'error', 'info', 'merged']
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>Tag</span>
        {tones.map((tone) => <Tag key={tone} label={tone} tone={tone} />)}
      </div>
      <div className={shared.row}>
        <span className={shared.label}>filled</span>
        {tones.map((tone) => <Tag filled key={tone} label={tone} tone={tone} />)}
      </div>
      <div className={shared.row}>
        <span className={shared.label}>icon, mono</span>
        <Tag icon={<EditNoteRoundedIcon />} label="Draft" />
        <Tag icon={<ContentCopyRoundedIcon />} label="1a2b3c4d" mono onClick={() => undefined} />
        <Tag label="作成者: 検証ユーザー" onRemove={() => undefined} removeLabel="作成者を外す" tone="primary" />
        <Tag disabled label="押せない" onClick={() => undefined} />
      </div>
      <div className={shared.row}>
        <span className={shared.label}>wrap</span>
        <span className={styles.narrow}><Tag label="src/features/mergeRequests/MergeRequestDetail.tsx:120" onRemove={() => undefined} removeLabel="コメント先を外す" wrap /></span>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>CountBadge</span>
        <CountBadge count={3} label="未読 3" />
        <CountBadge count={12} icon={<MarkChatUnreadRoundedIcon />} label="未読のコメント 12" />
      </div>
      <div className={shared.row}>
        <span className={shared.label}>ToggleChip</span>
        <ToggleChip label="レビュー依頼" onPressedChange={() => undefined} pressed />
        <ToggleChip label="担当" onPressedChange={() => undefined} pressed={false} />
        <ToggleChip disabled label="作成" onPressedChange={() => undefined} pressed={false} />
        <ToggleChip aria-label="👍 2" label={<><span aria-hidden>👍</span><span aria-hidden>2</span></>} onPressedChange={() => undefined} pressed reaction />
        <ToggleChip aria-label="🎉 1" busy label={<><span aria-hidden>🎉</span><span aria-hidden>1</span></>} onPressedChange={() => undefined} pressed={false} reaction />
      </div>
    </div>
  )
}
