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
  const [scheme, setScheme] = useState<string | null>('light')
  const [mode, setMode] = useState<string | null>('tree')
  const [layout, setLayout] = useState<string | null>('unified')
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
        <ToggleGroup size="sm" label="ファイルの並べ方" onValueChange={setMode} value={mode}>
          <ToggleGroupItem label="ツリー" value="tree"><AccountTreeOutlinedIcon /></ToggleGroupItem>
          <ToggleGroupItem label="一覧" value="list"><ViewListOutlinedIcon /></ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup disabled label="差分の表示" onValueChange={setLayout} value={layout}>
          <ToggleGroupItem value="unified">統合</ToggleGroupItem>
          <ToggleGroupItem value="split">左右</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Checkbox</span>
        <Checkbox checked onCheckedChange={() => undefined}>ソースブランチを削除</Checkbox>
        <Checkbox checked={false} onCheckedChange={() => undefined}>コミットをスカッシュ</Checkbox>
        <Checkbox checked disabled onCheckedChange={() => undefined}>変更できない</Checkbox>
        <Checkbox aria-label="下書きを選ぶ" checked={false} onCheckedChange={() => undefined} />
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Switch</span>
        <Switch checked onCheckedChange={() => undefined}>自動で更新</Switch>
        <Switch aria-label="アーカイブ済みを含める" checked={false} size="sm" onCheckedChange={() => undefined}>アーカイブ済み</Switch>
        <Switch checked size="sm" disabled onCheckedChange={() => undefined}>参加中だけ</Switch>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>RadioGroup</span>
        <RadioGroup label="接続先" onValueChange={setTarget} value={target}>
          <Radio value="gitlab.example.com">gitlab.example.com</Radio>
          <Radio value="gitlab.internal.example.org">gitlab.internal.example.org</Radio>
          <Radio disabled value="disabled">選べない接続先</Radio>
        </RadioGroup>
      </div>
    </div>
  )
}
