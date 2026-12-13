import { useState } from 'react'
import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '../../ui/Menu'
import { Popover, PopoverPopup, PopoverTrigger } from '../../ui/Popover'
import { SuggestionList } from '../../ui/SuggestionList'
import { Tooltip } from '../../ui/Tooltip'
import shared from './samples.module.css'
import styles from './Overlays.section.module.css'

export const id = 'overlays'
export const title = 'Tooltip, Menu, Popover and Dialog'
export const order = 60

/**
 * The triggers of Tooltip, Menu, Popover and Dialog, and the candidates under a field, open in place. The other
 * popups are modal and would cover the page, so they open only on a press.
 */
export function Samples() {
  const [dialogOpen, setDialogOpen] = useState(false)
  // A state, not a ref, so that the list, open from the start, renders again once its field is there.
  const [menuAnchor, setMenuAnchor] = useState<HTMLDivElement | null>(null)
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>Tooltip</span>
        <Tooltip content="Enter で検索"><Button>見た目だけ</Button></Tooltip>
        <Tooltip content="下書きのまま保存します" describes side="right"><Button>説明する</Button></Tooltip>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Menu</span>
        <Menu>
          <MenuTrigger><Button>その他の操作</Button></MenuTrigger>
          <MenuPopup align="end" side="bottom">
            <MenuItem onClick={() => undefined}>タイトルを編集</MenuItem>
            <MenuItem selected onClick={() => undefined}>選んでいる項目</MenuItem>
            <MenuItem disabled>使えない項目</MenuItem>
            <MenuItem danger onClick={() => undefined}>MRを閉じる</MenuItem>
          </MenuPopup>
        </Menu>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Popover</span>
        <Popover>
          <PopoverTrigger><Button>条件を編集</Button></PopoverTrigger>
          <PopoverPopup className={styles.popover} label="状態の条件" sideOffset={4}>
            ポップオーバーの中身
          </PopoverPopup>
        </Popover>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Dialog</span>
        <Button onClick={() => setDialogOpen(true)}>ダイアログを開く</Button>
        <Dialog onOpenChange={setDialogOpen} open={dialogOpen} size="xs">
          <DialogTitle>レビューを破棄しますか？</DialogTitle>
          <DialogBody>保留中のコメントを破棄します。</DialogBody>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)}>キャンセル</Button>
            <Button danger kind="primary" onClick={() => setDialogOpen(false)}>破棄する</Button>
          </DialogActions>
        </Dialog>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>候補の一覧</span>
        <div className={styles.openMenu}>
          <div className={styles.menuAnchor} ref={setMenuAnchor} />
          {menuAnchor ? <SuggestionList
            activeIndex={-1}
            anchor={menuAnchor}
            heading="条件を追加"
            id="overlay-sample-suggestions"
            label="追加できる条件"
            onChoose={() => undefined}
            open
            options={[{ key: 'author', label: '作成者' }, { key: 'labels', label: 'ラベル' }, { key: 'branch', label: 'ブランチ' }]}
          /> : null}
        </div>
      </div>
    </div>
  )
}
