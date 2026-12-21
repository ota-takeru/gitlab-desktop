import { Pressable } from '../../ui/Pressable'
import { ActionLink, TextLink } from '../../ui/TextLink'
import { frame } from '../../ui/lines'
import shared from './samples.module.css'
import styles from './Links.section.module.css'

export const id = 'links'
export const title = 'TextLink and Pressable'
export const order = 10

/** TextLink as a button and as a link, and a Pressable with the look its caller gives it. */
export function Samples() {
  const card = `${frame()} ${styles.pressableCard}`
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>TextLink</span>
        <TextLink onClick={() => undefined}>desktop-client</TextLink>
        <span>担当: <TextLink href="#catalog" tone="inherit">高橋 明里</TextLink></span>
        <ActionLink onClick={() => undefined}>変更のない行を表示</ActionLink>
        <TextLink external href="https://example.com/">外部のリンク</TextLink>
        <span className={styles.narrow}><TextLink truncate onClick={() => undefined}>src/features/mergeRequests/MergeRequestDetail.tsx</TextLink></span>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Pressable</span>
        <Pressable className={card} onClick={() => undefined}>MR 一覧を開く</Pressable>
        <Pressable className={card} disabled onClick={() => undefined}>押せない</Pressable>
      </div>
    </div>
  )
}
