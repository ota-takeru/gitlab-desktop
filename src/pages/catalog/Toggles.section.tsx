import AccountTreeOutlinedIcon from '../../ui/icons/AccountTreeOutlined'
import ViewListOutlinedIcon from '../../ui/icons/ViewListOutlined'
import { useState } from 'react'
import { Checkbox } from '../../ui/Checkbox'
import { Radio, RadioGroup } from '../../ui/Radio'
import { Switch } from '../../ui/Switch'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import shared from './samples.module.css'

export const id = 'toggles'
export const title = 'ToggleGroup, Checkbox, Switch and RadioGroup'
export const order = 40

/** ToggleGroup, Checkbox, Switch and RadioGroup, each chosen and not, enabled and disabled. */
export function Samples() {
  const [scheme, setScheme] = useState('light')
  const [mode, setMode] = useState('tree')
  const [layout, setLayout] = useState('unified')
  const [target, setTarget] = useState('gitlab.example.com')
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>ToggleGroup</span>
        <ToggleGroup label="配色" onValueChange={setScheme} value={scheme}>
          <ToggleGroupItem value="system">システム</ToggleGroupItem>
          <ToggleGroupItem value="light">ライト</ToggleGroupItem>
          <ToggleGroupItem value="dark">ダーク</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup dense label="ファイルの並べ方" onValueChange={setMode} value={mode}>
          <ToggleGroupItem label="ツリー" value="tree"><AccountTreeOutlinedIcon fontSize="small" /></ToggleGroupItem>
          <ToggleGroupItem label="一覧" value="list"><ViewListOutlinedIcon fontSize="small" /></ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup disabled label="差分の表示" onValueChange={setLayout} value={layout}>
          <ToggleGroupItem value="unified">統合</ToggleGroupItem>
          <ToggleGroupItem value="split">左右</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Checkbox</span>
        <Checkbox checked label="ソースブランチを削除" onCheckedChange={() => undefined} />
        <Checkbox checked={false} label="コミットをスカッシュ" onCheckedChange={() => undefined} />
        <Checkbox checked disabled label="変更できない" onCheckedChange={() => undefined} />
        <Checkbox aria-label="下書きを選ぶ" checked={false} onCheckedChange={() => undefined} />
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Switch</span>
        <Switch checked label="自動で更新" onCheckedChange={() => undefined} />
        <Switch aria-label="アーカイブ済みを含める" checked={false} compact label="アーカイブ済み" onCheckedChange={() => undefined} />
        <Switch checked compact disabled label="参加中だけ" onCheckedChange={() => undefined} />
      </div>
      <div className={shared.row}>
        <span className={shared.label}>RadioGroup</span>
        <RadioGroup label="接続先" onValueChange={setTarget} value={target}>
          <Radio label="gitlab.example.com" value="gitlab.example.com" />
          <Radio label="gitlab.internal.example.org" value="gitlab.internal.example.org" />
          <Radio disabled label="選べない接続先" value="disabled" />
        </RadioGroup>
      </div>
    </div>
  )
}
