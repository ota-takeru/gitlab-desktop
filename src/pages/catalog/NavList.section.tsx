import iconStyles from '../../ui/icon.module.css'
import RateReviewOutlinedIcon from '../../ui/icons/RateReviewOutlined'
import SourceOutlinedIcon from '../../ui/icons/SourceOutlined'
import WidgetsOutlinedIcon from '../../ui/icons/WidgetsOutlined'
import { MenuGroupLabel } from '../../ui/MenuGroupLabel'
import { MenuItemText } from '../../ui/MenuItemText'
import { NavList } from '../../ui/NavList'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import shared from './samples.module.css'
import styles from './NavList.section.module.css'

export const id = 'nav-list'
export const title = 'NavList, MenuGroupLabel and MenuItemText'
export const order = 60

/** A navigation list of Pressable rows (plain, selected, disabled), and the heading and two-line text of a menu. */
export function Samples() {
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>NavList</span>
        <NavList className={styles.list} label="ナビゲーションの例">
          <li><Pressable className={`${navItem} ${styles.row}`} onClick={() => undefined}><RateReviewOutlinedIcon className={iconStyles.lg} />MR一覧</Pressable></li>
          <li><Pressable aria-current="page" className={`${navItem} ${styles.row}`} data-selected="true" onClick={() => undefined}><SourceOutlinedIcon className={iconStyles.lg} />プロジェクト（選択中）</Pressable></li>
          <li><Pressable className={`${navItem} ${styles.row}`} disabled onClick={() => undefined}><WidgetsOutlinedIcon className={iconStyles.lg} />押せない</Pressable></li>
        </NavList>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Menu parts</span>
        <ul className={styles.menu}>
          <MenuGroupLabel>プロジェクトのテンプレート</MenuGroupLabel>
          <li className={styles.menuItem}><MenuItemText primary="レビュー依頼" secondary="変更点と確認してほしい所を書きます。長い説明は一行で切れます。" truncate /></li>
          <li className={styles.menuItem}><MenuItemText primary="リベース" secondary="3コミット遅れ" /></li>
        </ul>
      </div>
    </div>
  )
}
