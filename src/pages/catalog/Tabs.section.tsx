import { useState } from 'react'

import iconStyles from '../../ui/icon.module.css'
import ForumOutlinedIcon from '../../ui/icons/ForumOutlined'
import HistoryRoundedIcon from '../../ui/icons/HistoryRounded'
import { EmojiTabs, Tab, Tabs } from '../../ui/Tabs'
import shared from './samples.module.css'
import styles from './Tabs.section.module.css'

export const id = 'tabs'
export const title = 'Tabs'
export const order = 60

/** The kinds of Tabs the app uses, so their screenshots catch a change. */
export function Samples() {
  const [tab, setTab] = useState('overview')
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>default</span>
        <div className={styles.bar}>
          <Tabs label="MRの表示（サンプル）" onValueChange={setTab} value={tab}>
            <Tab label="概要" value="overview" />
            <Tab label="議論" value="discussion" />
            <Tab label="変更" value="changes" />
          </Tabs>
        </div>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>icon</span>
        <div className={styles.bar}>
          <Tabs label="アイコン付きのタブ（サンプル）" value="discussion">
            <Tab icon={<ForumOutlinedIcon className={iconStyles.xl} />} label="議論" value="discussion" />
            <Tab icon={<HistoryRoundedIcon className={iconStyles.xl} />} label="履歴" value="history" />
          </Tabs>
        </div>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>overflow scroll</span>
        <div className={styles.narrow}>
          <Tabs label="はみ出すタブ（サンプル）" overflow="scroll" value="overview">
            <Tab label="概要" value="overview" />
            <Tab label="MR" value="mrs" />
            <Tab label="履歴" value="history" />
            <Tab label="コード" value="code" />
            <Tab label="ブランチ" value="branches" />
          </Tabs>
        </div>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>EmojiTabs</span>
        <div className={styles.picker}>
          <EmojiTabs label="絵文字の分類（サンプル）" value="recent">
            <Tab aria-label="最近" icon={<HistoryRoundedIcon className={iconStyles.lg} />} title="最近" value="recent" />
            <Tab aria-label="顔" label="😀" title="顔" value="faces" />
            <Tab aria-label="動物" label="🐶" title="動物" value="animals" />
            <Tab aria-label="食べ物" label="🍎" title="食べ物" value="food" />
          </EmojiTabs>
        </div>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>none selected</span>
        <div className={styles.picker}>
          <EmojiTabs label="選択のない絵文字の分類（サンプル）" value={null}>
            <Tab aria-label="最近" icon={<HistoryRoundedIcon className={iconStyles.lg} />} title="最近" value="recent" />
            <Tab aria-label="顔" label="😀" title="顔" value="faces" />
            <Tab aria-label="動物" label="🐶" title="動物" value="animals" />
          </EmojiTabs>
        </div>
      </div>
    </div>
  )
}
