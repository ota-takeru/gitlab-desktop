import CloseRoundedIcon from '../ui/icons/CloseRounded'
import PushPinOutlinedIcon from '../ui/icons/PushPinOutlined'
import RefreshRoundedIcon from '../ui/icons/RefreshRounded'
import ArrowForwardRoundedIcon from '../ui/icons/ArrowForwardRounded'
import { Button } from '../ui/Button'
import { ButtonLink } from '../ui/ButtonLink'
import { IconButton } from '../ui/IconButton'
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
