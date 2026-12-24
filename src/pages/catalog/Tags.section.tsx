import { CountBadge } from '../../ui/CountBadge'
import { Tag, Chip, TargetChip, type TagTone } from '../../ui/Tag'
import AssignmentIndOutlinedIcon from '../../ui/icons/AssignmentIndOutlined'
import PersonSearchOutlinedIcon from '../../ui/icons/PersonSearchOutlined'
import { ToggleChip, ReactionChip } from '../../ui/ToggleChip'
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
  const tones: TagTone[] = ['neutral', 'primary', 'success', 'warning', 'danger', 'info', 'merged']
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>Tag</span>
        {tones.map((tone) => <Tag key={tone} tone={tone}>{tone}</Tag>)}
      </div>
      <div className={shared.row}>
        <span className={shared.label}>filled</span>
        {tones.map((tone) => <Tag variant="solid" key={tone} tone={tone}>{tone}</Tag>)}
      </div>
      <div className={shared.row}>
        <span className={shared.label}>icon, mono</span>
        <Tag icon={<EditNoteRoundedIcon />}>Draft</Tag>
        <Chip icon={<ContentCopyRoundedIcon />} mono onClick={() => undefined}>1a2b3c4d</Chip>
        <Chip onRemove={() => undefined} removeLabel="作成者を外す" tone="primary">作成者: 検証ユーザー</Chip>
        <Chip disabled onClick={() => undefined}>押せない</Chip>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>TargetChip</span>
        <span className={styles.narrow}><TargetChip onRemove={() => undefined} removeLabel="コメント先を外す">src/features/mergeRequests/MergeRequestDetail.tsx:120</TargetChip></span>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>CountBadge</span>
        <CountBadge count={3} label="未読 3" />
        <CountBadge count={12} icon={<MarkChatUnreadRoundedIcon />} label="未読のコメント 12" />
      </div>
      <div className={shared.row}>
        <span className={shared.label}>ToggleChip</span>
        <ToggleChip onPressedChange={() => undefined} pressed>レビュー依頼</ToggleChip>
        <ToggleChip onPressedChange={() => undefined} pressed={false}>自分のMR</ToggleChip>
        <ToggleChip disabled onPressedChange={() => undefined} pressed={false}>選べない条件</ToggleChip>
        <ToggleChip icon={<PersonSearchOutlinedIcon />} onPressedChange={() => undefined} pressed size="md">レビュー依頼</ToggleChip>
        <ToggleChip icon={<AssignmentIndOutlinedIcon />} onPressedChange={() => undefined} pressed={false} size="md">自分のMR</ToggleChip>
        <ReactionChip aria-label="👍 2" onPressedChange={() => undefined} pressed>{<><span aria-hidden>👍</span><span aria-hidden>2</span></>}</ReactionChip>
        <ReactionChip aria-label="🎉 1" busy onPressedChange={() => undefined} pressed={false}>{<><span aria-hidden>🎉</span><span aria-hidden>1</span></>}</ReactionChip>
      </div>
    </div>
  )
}
