import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import styles from './Alert.section.module.css'

export const id = 'alert'
export const title = 'Alert'
export const order = 50

/** The tones and parts of Alert, so their screenshots catch a change. */
export function Samples() {
  return (
    <div className={styles.stack}>
      <Alert tone="info">接続設定を確認しています。</Alert>
      <Alert tone="success">Rust runtime に接続できました。</Alert>
      <Alert tone="warning">一部の情報を読み込めませんでした。</Alert>
      <Alert tone="error">接続先を確認できませんでした。</Alert>
      <Alert action={<Button icon={<RefreshRoundedIcon />} kind="neutral">再試行</Button>} tone="error">一覧を読み込めませんでした。</Alert>
      <Alert onClose={() => undefined} tone="warning">位置を合わせられなかったコメントがあります。</Alert>
      <Alert icon={false} live="polite" tone="info">アイコンのない通知です。</Alert>
      <Alert banner tone="warning">GitLab への再接続が必要です。</Alert>
    </div>
  )
}
