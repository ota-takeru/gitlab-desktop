import CloseRoundedIcon from '../ui/icons/CloseRounded'
import PushPinOutlinedIcon from '../ui/icons/PushPinOutlined'
import RefreshRoundedIcon from '../ui/icons/RefreshRounded'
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
