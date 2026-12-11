import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import PushPinOutlinedIcon from '../../ui/icons/PushPinOutlined'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { IconButton } from '../../ui/IconButton'
import shared from './samples.module.css'
import styles from './IconButton.section.module.css'

export const id = 'icon-button'
export const title = 'IconButton'
export const order = 30

/** The states of IconButton, so their screenshots catch a change. */
export function Samples() {
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>default</span>
        <IconButton label="再読み込み"><RefreshRoundedIcon /></IconButton>
        <IconButton label="ピン留め" tone="primary"><PushPinOutlinedIcon /></IconButton>
        <IconButton label="ピン留め" pressed tone="primary"><PushPinOutlinedIcon /></IconButton>
        <IconButton disabled label="再読み込み"><RefreshRoundedIcon /></IconButton>
        <IconButton label="再読み込み" tooltip><RefreshRoundedIcon /></IconButton>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>compact</span>
        <IconButton compact label="閉じる"><CloseRoundedIcon fontSize="inherit" /></IconButton>
        <IconButton compact label="ピン留め" tone="primary"><PushPinOutlinedIcon fontSize="inherit" /></IconButton>
        <IconButton compact disabled label="閉じる"><CloseRoundedIcon fontSize="inherit" /></IconButton>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>floating</span>
        <div className={styles.floatingStage}><IconButton floating label="閉じる"><CloseRoundedIcon /></IconButton></div>
      </div>
    </div>
  )
}
