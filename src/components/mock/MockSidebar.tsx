import BookmarkBorderOutlinedIcon from '../../ui/icons/BookmarkBorderOutlined'
import ChevronLeftOutlinedIcon from '../../ui/icons/ChevronLeftOutlined'
import ChevronRightOutlinedIcon from '../../ui/icons/ChevronRightOutlined'
import DarkModeOutlinedIcon from '../../ui/icons/DarkModeOutlined'
import FolderOpenOutlinedIcon from '../../ui/icons/FolderOpenOutlined'
import HistoryOutlinedIcon from '../../ui/icons/HistoryOutlined'
import LightModeOutlinedIcon from '../../ui/icons/LightModeOutlined'
import RateReviewOutlinedIcon from '../../ui/icons/RateReviewOutlined'
import SearchOutlinedIcon from '../../ui/icons/SearchOutlined'
import Box from '@mui/material/Box'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './MockSidebar.module.css'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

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
    <Box
      component="aside"
      sx={{
        bgcolor: 'background.paper',
        borderRight: 1,
        borderColor: 'divider',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        overflow: 'hidden',
        width: collapsed ? 48 : 152,
        '@media (max-width: 1100px)': { width: 48 },
      }}
    >
      <Stack sx={{ minHeight: 0, p: 1, flex: 1 }}>
        <Stack
          direction="row"
          sx={{
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            minHeight: 36,
            px: 0.5,
            py: 0.25,
            '@media (max-width: 1100px)': { display: 'none' },
          }}
        >
          <IconButton
              label={collapsed ? 'ナビゲーションを展開' : 'ナビゲーションを折りたたむ'}
              onClick={onToggleCollapsed}
             tooltip>
              {collapsed ? <ChevronRightOutlinedIcon sx={{ fontSize: 18 }} /> : <ChevronLeftOutlinedIcon sx={{ fontSize: 18 }} />}
            </IconButton>
        </Stack>

        <Box component="nav" aria-label="モック画面のナビゲーション" sx={{ mt: 0.75 }}>
          <NavList>
            {navigation.map(({ caption, icon: Icon, key, label }) => (
              <Tooltip key={key} placement="right" title={label} disableHoverListener={false}>
                <Pressable
                  aria-current={section === key ? 'page' : undefined}
                  aria-label={`${label} ${caption}`}
                  className={[navItem, styles.item, collapsed ? styles.collapsed : ''].join(' ')}
                  data-selected={section === key ? 'true' : undefined}
                  onClick={() => onSectionChange(key)}
                >
                  <Box sx={{ color: 'inherit', display: 'inline-flex', flexShrink: 0, minWidth: 30, '@media (max-width: 1100px)': { minWidth: 0 }, ...(collapsed ? { minWidth: 0 } : {}) }}>
                    <Icon sx={{ fontSize: 19 }} />
                  </Box>
                  <Box sx={{ flex: '1 1 auto', m: 0, minWidth: 0, ...(collapsed ? { display: 'none' } : {}), '@media (max-width: 1100px)': { display: 'none' } }}>
                    <Typography component="span" sx={{ display: 'block', fontSize: 'body2.fontSize', fontWeight: 'fontWeightBold' }} variant="body1">{label}</Typography>
                  </Box>
                </Pressable>
              </Tooltip>
            ))}
          </NavList>
        </Box>

        <Box sx={{ flex: 1 }} />
        <Tooltip placement="right" title="UIカタログ">
          <Pressable
            aria-current={section === 'catalog' ? 'page' : undefined}
            aria-label="UIカタログ 共通パターン"
            className={[navItem, styles.item, styles.catalog, collapsed ? styles.collapsed : ''].join(' ')}
            data-selected={section === 'catalog' ? 'true' : undefined}
            onClick={() => onSectionChange('catalog')}
          >
            <Box sx={{ color: 'inherit', display: 'inline-flex', flexShrink: 0, minWidth: 30, '@media (max-width: 1100px)': { minWidth: 0 }, ...(collapsed ? { minWidth: 0 } : {}) }}>
              <BookmarkBorderOutlinedIcon sx={{ fontSize: 18 }} />
            </Box>
            <Box sx={{ flex: '1 1 auto', m: 0, minWidth: 0, ...(collapsed ? { display: 'none' } : {}), '@media (max-width: 1100px)': { display: 'none' } }}>
              <Typography component="span" sx={{ display: 'block', fontSize: 'caption.fontSize', fontWeight: 'fontWeightBold' }} variant="body1">UIカタログ</Typography>
            </Box>
          </Pressable>
        </Tooltip>
      </Stack>

      <Stack spacing={0.5} sx={{ borderTop: 1, borderColor: 'divider', p: 0.5 }}>
        <Stack
          direction="row"
          sx={{
            alignItems: 'center',
            justifyContent: 'space-between',
            ...(collapsed ? { flexDirection: 'column' } : {}),
            '@media (max-width: 1100px)': { flexDirection: 'column', justifyContent: 'center' },
          }}
        >
          <IconButton label="基盤画面へ戻る" onClick={onBackToFoundation} tooltip>
              <HistoryOutlinedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          <IconButton
              label={mode === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
              onClick={onModeChange}
             tooltip={mode === 'dark' ? 'ライトモード' : 'ダークモード'}>
              {mode === 'dark' ? <LightModeOutlinedIcon sx={{ fontSize: 17 }} /> : <DarkModeOutlinedIcon sx={{ fontSize: 17 }} />}
            </IconButton>
        </Stack>
      </Stack>
    </Box>
  )
}
