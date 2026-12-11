import CloseRoundedIcon from '../ui/icons/CloseRounded'
import PushPinOutlinedIcon from '../ui/icons/PushPinOutlined'
import RefreshRoundedIcon from '../ui/icons/RefreshRounded'
import ArrowForwardRoundedIcon from '../ui/icons/ArrowForwardRounded'
import { Button } from '../ui/Button'
import { ButtonLink } from '../ui/ButtonLink'
import { IconButton } from '../ui/IconButton'
import { Pressable } from '../ui/Pressable'
import { TextLink } from '../ui/TextLink'
import { CountBadge } from '../ui/CountBadge'
import { Tag, type TagTone } from '../ui/Tag'
import { ToggleChip } from '../ui/ToggleChip'
import ContentCopyRoundedIcon from '../ui/icons/ContentCopyRounded'
import EditNoteRoundedIcon from '../ui/icons/EditNoteRounded'
import MarkChatUnreadRoundedIcon from '../ui/icons/MarkChatUnreadRounded'
import styles from './ActionSamples.module.css'

/** The states of the src/ui actions (s2-actions-calls), so their screenshots catch a change. */
export function IconButtonSamples() {
  return (
    <div>
      <div className={styles.row}>
        <span className={styles.label}>default</span>
        <IconButton label="再読み込み"><RefreshRoundedIcon /></IconButton>
        <IconButton label="ピン留め" tone="primary"><PushPinOutlinedIcon /></IconButton>
        <IconButton label="ピン留め" pressed tone="primary"><PushPinOutlinedIcon /></IconButton>
        <IconButton disabled label="再読み込み"><RefreshRoundedIcon /></IconButton>
        <IconButton label="再読み込み" tooltip><RefreshRoundedIcon /></IconButton>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>compact</span>
        <IconButton compact label="閉じる"><CloseRoundedIcon fontSize="inherit" /></IconButton>
        <IconButton compact label="ピン留め" tone="primary"><PushPinOutlinedIcon fontSize="inherit" /></IconButton>
        <IconButton compact disabled label="閉じる"><CloseRoundedIcon fontSize="inherit" /></IconButton>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>floating</span>
        <div className={styles.floatingStage}><IconButton floating label="閉じる"><CloseRoundedIcon /></IconButton></div>
      </div>
    </div>
  )
}

/** The kinds and states of Button and ButtonLink. */
export function ButtonSamples() {
  const kinds = ['primary', 'secondary', 'plain', 'neutral'] as const
  return (
    <div>
      {kinds.map((kind) => (
        <div className={styles.row} key={kind}>
          <span className={styles.label}>{kind}</span>
          <Button kind={kind}>保存</Button>
          <Button icon={<RefreshRoundedIcon />} kind={kind}>再読み込み</Button>
          <Button compact kind={kind}>表示</Button>
          <Button disabled kind={kind}>保存</Button>
          {kind === 'neutral' ? null : <Button danger kind={kind}>削除</Button>}
        </div>
      ))}
      <div className={styles.row}>
        <span className={styles.label}>pressed</span>
        <Button kind="secondary" pressed>Blame</Button>
        <Button kind="secondary" pressed={false}>Blame</Button>
        <Button kind="neutral" pressed>説明</Button>
        <Button kind="neutral" pressed={false}>説明</Button>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>quiet, link</span>
        <Button kind="quiet">担当者: 未設定</Button>
        <ButtonLink endIcon={<ArrowForwardRoundedIcon />} href="#catalog" kind="secondary">開く</ButtonLink>
        <ButtonLink href="#catalog" kind="primary">設定を開く</ButtonLink>
      </div>
    </div>
  )
}

/** TextLink as a button and as a link, and a Pressable with the look its caller gives it. */
export function LinkSamples() {
  return (
    <div>
      <div className={styles.row}>
        <span className={styles.label}>TextLink</span>
        <TextLink onClick={() => undefined}>desktop-client</TextLink>
        <span>担当: <TextLink href="#catalog" tone="inherit">高橋 明里</TextLink></span>
        <TextLink external href="https://example.com/">外部のリンク</TextLink>
        <span className={styles.narrow}><TextLink truncate onClick={() => undefined}>src/features/mergeRequests/MergeRequestDetail.tsx</TextLink></span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Pressable</span>
        <Pressable className={styles.pressableCard} onClick={() => undefined}>MR 一覧を開く</Pressable>
        <Pressable className={styles.pressableCard} disabled onClick={() => undefined}>押せない</Pressable>
      </div>
    </div>
  )
}

/** The tones and states of Tag, CountBadge and ToggleChip. */
export function TagSamples() {
  const tones: TagTone[] = ['neutral', 'primary', 'success', 'warning', 'error', 'info', 'merged']
  return (
    <div>
      <div className={styles.row}>
        <span className={styles.label}>Tag</span>
        {tones.map((tone) => <Tag key={tone} label={tone} tone={tone} />)}
      </div>
      <div className={styles.row}>
        <span className={styles.label}>filled</span>
        {tones.map((tone) => <Tag filled key={tone} label={tone} tone={tone} />)}
      </div>
      <div className={styles.row}>
        <span className={styles.label}>icon, mono</span>
        <Tag icon={<EditNoteRoundedIcon />} label="Draft" />
        <Tag icon={<ContentCopyRoundedIcon />} label="1a2b3c4d" mono onClick={() => undefined} />
        <Tag label="作成者: 検証ユーザー" onRemove={() => undefined} removeLabel="作成者を外す" tone="primary" />
        <Tag disabled label="押せない" onClick={() => undefined} />
      </div>
      <div className={styles.row}>
        <span className={styles.label}>wrap</span>
        <span className={styles.narrow}><Tag label="src/features/mergeRequests/MergeRequestDetail.tsx:120" onRemove={() => undefined} removeLabel="コメント先を外す" wrap /></span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>CountBadge</span>
        <CountBadge count={3} label="未読 3" />
        <CountBadge count={12} icon={<MarkChatUnreadRoundedIcon />} label="未読のコメント 12" />
      </div>
      <div className={styles.row}>
        <span className={styles.label}>ToggleChip</span>
        <ToggleChip label="レビュー依頼" onPressedChange={() => undefined} pressed />
        <ToggleChip label="担当" onPressedChange={() => undefined} pressed={false} />
        <ToggleChip disabled label="作成" onPressedChange={() => undefined} pressed={false} />
        <ToggleChip aria-label="👍 2" label={<><span aria-hidden>👍</span><span aria-hidden>2</span></>} onPressedChange={() => undefined} pressed reaction />
        <ToggleChip aria-label="🎉 1" busy label={<><span aria-hidden>🎉</span><span aria-hidden>1</span></>} onPressedChange={() => undefined} pressed={false} reaction />
      </div>
    </div>
  )
}
