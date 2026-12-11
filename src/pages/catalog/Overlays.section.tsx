import { useRef, useState } from 'react'
import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Menu, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from '../../ui/Menu'
import { Popover, PopoverPopup } from '../../ui/Popover'
import { Tooltip } from '../../ui/Tooltip'
import shared from './samples.module.css'
import styles from './Overlays.section.module.css'

export const id = 'overlays'
export const title = 'Tooltip, Menu, Popover and Dialog'
export const order = 60

/**
 * The triggers of Tooltip, Menu, Popover and Dialog, and a menu that is not modal, open in place. The other
 * popups are modal and would cover the page, so they open only on a press.
 */
export function Samples() {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [popoverOpen, setPopoverOpen] = useState(false)
  const popoverAnchor = useRef<HTMLButtonElement>(null)
  // A state, not a ref, so that the menu, open from the start, renders again once its anchor is there.
  const [menuAnchor, setMenuAnchor] = useState<HTMLDivElement | null>(null)
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>Tooltip</span>
        <Tooltip content="Enter で検索"><Button>名前を示す</Button></Tooltip>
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
        <Button onClick={() => setPopoverOpen(true)} ref={popoverAnchor}>条件を編集</Button>
        <Popover onOpenChange={setPopoverOpen} open={popoverOpen}>
          <PopoverPopup anchor={popoverAnchor} className={styles.popover} label="状態の条件" sideOffset={4}>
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
        <span className={shared.label}>開いた Menu</span>
        <div className={styles.openMenu}>
          <div className={styles.menuAnchor} ref={setMenuAnchor} />
          <Menu modal={false} open>
            <MenuPopup anchor={menuAnchor} label="追加できる条件" width="anchor">
              <MenuGroupLabel>条件を追加</MenuGroupLabel>
              <MenuItem onClick={() => undefined}>作成者</MenuItem>
              <MenuItem onClick={() => undefined}>ラベル</MenuItem>
              <MenuItem onClick={() => undefined}>ブランチ</MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>
    </div>
  )
}
