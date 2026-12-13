import BookmarkBorderOutlinedIcon from '../../ui/icons/BookmarkBorderOutlined'
import ChevronLeftOutlinedIcon from '../../ui/icons/ChevronLeftOutlined'
import ChevronRightOutlinedIcon from '../../ui/icons/ChevronRightOutlined'
import DarkModeOutlinedIcon from '../../ui/icons/DarkModeOutlined'
import FolderOpenOutlinedIcon from '../../ui/icons/FolderOpenOutlined'
import HistoryOutlinedIcon from '../../ui/icons/HistoryOutlined'
import LightModeOutlinedIcon from '../../ui/icons/LightModeOutlined'
import RateReviewOutlinedIcon from '../../ui/icons/RateReviewOutlined'
import SearchOutlinedIcon from '../../ui/icons/SearchOutlined'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './MockSidebar.module.css'
import { Tooltip } from '../../ui/Tooltip'

export type MockSection = 'review' | 'projects' | 'search' | 'catalog'

interface MockSidebarProps {
  collapsed?: boolean
  mode: 'light' | 'dark'
  section: MockSection
  onModeChange: () => void
  onSectionChange: (section: MockSection) => void
  onBackToFoundation: () => void
  onToggleCollapsed?: () => void
}

const navigation = [
  { key: 'review' as const, label: 'レビュー', caption: '確認が必要なMR', icon: RateReviewOutlinedIcon },
  { key: 'projects' as const, label: 'プロジェクト', caption: '対象を切り替える', icon: FolderOpenOutlinedIcon },
  { key: 'search' as const, label: 'MRを検索', caption: '過去の変更を探す', icon: SearchOutlinedIcon },
]

export function MockSidebar({
  collapsed = false,
  mode,
  section,
  onModeChange,
  onSectionChange,
  onBackToFoundation,
  onToggleCollapsed,
}: MockSidebarProps) {
  return (
    <aside className={styles.sidebar} data-collapsed={collapsed ? 'true' : undefined}>
      <div className={styles.body}>
        <div className={styles.toggleRow}>
          <IconButton
              label={collapsed ? 'ナビゲーションを展開' : 'ナビゲーションを折りたたむ'}
              onClick={onToggleCollapsed}
             tooltip>
              {collapsed ? <ChevronRightOutlinedIcon className={styles.utilityIcon} /> : <ChevronLeftOutlinedIcon className={styles.utilityIcon} />}
            </IconButton>
        </div>

        <nav className={styles.nav} aria-label="モック画面のナビゲーション">
          <NavList>
            {navigation.map(({ caption, icon: Icon, key, label }) => (
              <Tooltip key={key} side="right" content={label}>
                <Pressable
                  aria-current={section === key ? 'page' : undefined}
                  aria-label={`${label} ${caption}`}
                  className={[navItem, styles.item, collapsed ? styles.collapsed : ''].join(' ')}
                  data-selected={section === key ? 'true' : undefined}
                  onClick={() => onSectionChange(key)}
                >
                  <span className={styles.itemIcon}>
                    <Icon className={styles.placeIcon} />
                  </span>
                  <span className={styles.itemLabel}>
                    <span className={styles.placeLabel}>{label}</span>
                  </span>
                </Pressable>
              </Tooltip>
            ))}
          </NavList>
        </nav>

        <div className={styles.spacer} />
        <Tooltip side="right" content="UIカタログ">
          <Pressable
            aria-current={section === 'catalog' ? 'page' : undefined}
            aria-label="UIカタログ 共通パターン"
            className={[navItem, styles.item, styles.catalog, collapsed ? styles.collapsed : ''].join(' ')}
            data-selected={section === 'catalog' ? 'true' : undefined}
            onClick={() => onSectionChange('catalog')}
          >
            <span className={styles.itemIcon}>
              <BookmarkBorderOutlinedIcon className={styles.utilityIcon} />
            </span>
            <span className={styles.itemLabel}>
              <span className={styles.catalogLabel}>UIカタログ</span>
            </span>
          </Pressable>
        </Tooltip>
      </div>

      <div className={styles.footer}>
        <div className={styles.footerRow}>
          <IconButton label="基盤画面へ戻る" onClick={onBackToFoundation} tooltip>
              <HistoryOutlinedIcon className={styles.footerIcon} />
            </IconButton>
          <IconButton
              label={mode === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
              onClick={onModeChange}
             tooltip={mode === 'dark' ? 'ライトモード' : 'ダークモード'}>
              {mode === 'dark' ? <LightModeOutlinedIcon className={styles.footerIcon} /> : <DarkModeOutlinedIcon className={styles.footerIcon} />}
            </IconButton>
        </div>
      </div>
    </aside>
  )
}
