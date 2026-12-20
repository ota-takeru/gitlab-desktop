import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert, Banner } from '../../ui/Alert'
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
      <Alert tone="danger">接続先を確認できませんでした。</Alert>
      <Alert action={<Button icon={<RefreshRoundedIcon />} tone="neutral">再試行</Button>} tone="danger">一覧を読み込めませんでした。</Alert>
      <Alert onClose={() => undefined} tone="warning">位置を合わせられなかったコメントがあります。</Alert>
      <Alert live="polite" tone="info">バックグラウンドで更新しています。</Alert>
      <Banner tone="warning">GitLab への再接続が必要です。</Banner>
    </div>
  )
}
