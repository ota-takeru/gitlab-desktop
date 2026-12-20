import { useState } from 'react'
import { FileButton } from '../../ui/FileButton'
import AttachFileRoundedIcon from '../../ui/icons/AttachFileRounded'
import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import PushPinOutlinedIcon from '../../ui/icons/PushPinOutlined'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { FloatingIconButton, IconButton } from '../../ui/IconButton'
import shared from './samples.module.css'
import styles from './IconButton.section.module.css'

export const id = 'icon-button'
export const title = 'IconButton and FileButton'
export const order = 30

/** The states of IconButton, so their screenshots catch a change. */
export function Samples() {
  const [fileName, setFileName] = useState('')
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
        <span className={shared.label}>sm</span>
        <IconButton size="sm" label="閉じる"><CloseRoundedIcon /></IconButton>
        <IconButton size="sm" label="ピン留め" tone="primary"><PushPinOutlinedIcon /></IconButton>
        <IconButton size="sm" disabled label="閉じる"><CloseRoundedIcon /></IconButton>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>floating</span>
        <div className={styles.floatingStage}><FloatingIconButton label="閉じる"><CloseRoundedIcon /></FloatingIconButton></div>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>FileButton</span>
        <FileButton inputLabel="添付ファイルを選択" label="ファイルを添付" onSelect={file => setFileName(file.name)} tooltip>
          <AttachFileRoundedIcon />
        </FileButton>
        <span role="status">{fileName}</span>
      </div>
    </div>
  )
}
