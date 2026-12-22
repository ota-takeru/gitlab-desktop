import { useState } from 'react'
import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Input } from '../../ui/Input'
import { Menu, MenuCheckboxItem, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from '../../ui/Menu'
import { Popover, PopoverPopup, PopoverTrigger } from '../../ui/Popover'
import { SuggestionList } from '../../ui/SuggestionList'
import { PathTooltip, PathTooltipGroup } from '../../ui/PathTooltip'
import { Scroll } from '../../ui/Scroll'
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
  const [editing, setEditing] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [wrap, setWrap] = useState(true)
  const [layout, setLayout] = useState<'unified' | 'split'>('unified')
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
        <span className={shared.label}>PathTooltip</span>
        <Scroll className={styles.paths} aria-label="ファイル一覧のサンプル">
          <PathTooltipGroup>
            {['Input', 'Select', 'TextArea', 'Button'].map(name =>
              <PathTooltip directory="src/ui" name={name + '.tsx'} key={name}>
                <Button>{name}.tsx</Button>
              </PathTooltip>)}
          </PathTooltipGroup>
        </Scroll>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Menu</span>
        <Menu>
          <MenuTrigger><Button>その他の操作</Button></MenuTrigger>
          <MenuPopup align="end" side="bottom">
            <MenuItem onClick={() => setEditing(true)}>タイトルを編集</MenuItem>
            <MenuItem selected onClick={() => undefined}>選んでいる項目</MenuItem>
            <MenuItem disabled>使えない項目</MenuItem>
            <MenuItem shortcut="]" onClick={() => undefined}>次のファイル</MenuItem>
            <MenuSeparator />
            <MenuRadioGroup label="差分の表示形式" onValueChange={setLayout} value={layout}>
              <MenuRadioItem value="unified">統合表示</MenuRadioItem>
              <MenuRadioItem value="split">左右に並べて比較</MenuRadioItem>
            </MenuRadioGroup>
            <MenuSeparator />
            <MenuCheckboxItem checked={wrap} onCheckedChange={setWrap}>長い行を折り返す</MenuCheckboxItem>
            <MenuSeparator />
            <MenuItem tone="danger" onClick={() => undefined}>MRを閉じる</MenuItem>
          </MenuPopup>
        </Menu>
        <Dialog open={editing} onOpenChange={setEditing} width="xs">
          <DialogTitle>タイトルを編集</DialogTitle>
          <DialogBody><Input aria-label="タイトル" autoFocus /></DialogBody>
        </Dialog>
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
        <Dialog onOpenChange={setDialogOpen} open={dialogOpen} width="xs">
          <DialogTitle>レビューを破棄しますか？</DialogTitle>
          <DialogBody>保留中のコメントを破棄します。</DialogBody>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)}>キャンセル</Button>
            <Button tone="danger" variant="solid" onClick={() => setDialogOpen(false)}>破棄する</Button>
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
