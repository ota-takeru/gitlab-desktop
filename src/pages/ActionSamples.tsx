import CloseRoundedIcon from '../ui/icons/CloseRounded'
import PushPinOutlinedIcon from '../ui/icons/PushPinOutlined'
import RefreshRoundedIcon from '../ui/icons/RefreshRounded'
import ArrowForwardRoundedIcon from '../ui/icons/ArrowForwardRounded'
import AccountTreeOutlinedIcon from '../ui/icons/AccountTreeOutlined'
import ViewListOutlinedIcon from '../ui/icons/ViewListOutlined'
import { useState } from 'react'
import { Button } from '../ui/Button'
import { ButtonLink } from '../ui/ButtonLink'
import { Checkbox } from '../ui/Checkbox'
import { IconButton } from '../ui/IconButton'
import { Pressable } from '../ui/Pressable'
import { Radio, RadioGroup } from '../ui/Radio'
import { Switch } from '../ui/Switch'
import { TextLink } from '../ui/TextLink'
import { ToggleGroup, ToggleGroupItem } from '../ui/ToggleGroup'
import styles from './ActionSamples.module.css'

/** The states of the src/ui actions (s2-actions-calls), so their screenshots catch a change. */
export function IconButtonSamples() {
  return (
    <div>
      <div className={styles.row}>
        <span className={styles.label}>default</span>
        <IconButton label="再読み込み"><RefreshRoundedIcon /></IconButton>
        <IconButton label="ピン留め" tone="primary"><PushPinOutlinedIcon /></IconButton>
        <IconButton label="ピン留め" pressed tone="primary"><PushPinOutlinedIcon /></IconButton>
        <IconButton disabled label="再読み込み"><RefreshRoundedIcon /></IconButton>
        <IconButton label="再読み込み" tooltip><RefreshRoundedIcon /></IconButton>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>compact</span>
        <IconButton compact label="閉じる"><CloseRoundedIcon fontSize="inherit" /></IconButton>
        <IconButton compact label="ピン留め" tone="primary"><PushPinOutlinedIcon fontSize="inherit" /></IconButton>
        <IconButton compact disabled label="閉じる"><CloseRoundedIcon fontSize="inherit" /></IconButton>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>floating</span>
        <div className={styles.floatingStage}><IconButton floating label="閉じる"><CloseRoundedIcon /></IconButton></div>
      </div>
    </div>
  )
}

/** The kinds and states of Button and ButtonLink. */
export function ButtonSamples() {
  const kinds = ['primary', 'secondary', 'plain', 'neutral'] as const
  return (
    <div>
      {kinds.map((kind) => (
        <div className={styles.row} key={kind}>
          <span className={styles.label}>{kind}</span>
          <Button kind={kind}>保存</Button>
          <Button icon={<RefreshRoundedIcon />} kind={kind}>再読み込み</Button>
          <Button compact kind={kind}>表示</Button>
          <Button disabled kind={kind}>保存</Button>
          {kind === 'neutral' ? null : <Button danger kind={kind}>削除</Button>}
        </div>
      ))}
      <div className={styles.row}>
        <span className={styles.label}>pressed</span>
        <Button kind="secondary" pressed>Blame</Button>
        <Button kind="secondary" pressed={false}>Blame</Button>
        <Button kind="neutral" pressed>説明</Button>
        <Button kind="neutral" pressed={false}>説明</Button>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>quiet, link</span>
        <Button kind="quiet">担当者: 未設定</Button>
        <ButtonLink endIcon={<ArrowForwardRoundedIcon />} href="#catalog" kind="secondary">開く</ButtonLink>
        <ButtonLink href="#catalog" kind="primary">設定を開く</ButtonLink>
      </div>
    </div>
  )
}

/** TextLink as a button and as a link, and a Pressable with the look its caller gives it. */
export function LinkSamples() {
  return (
    <div>
      <div className={styles.row}>
        <span className={styles.label}>TextLink</span>
        <TextLink onClick={() => undefined}>desktop-client</TextLink>
        <span>担当: <TextLink href="#catalog" tone="inherit">高橋 明里</TextLink></span>
        <TextLink external href="https://example.com/">外部のリンク</TextLink>
        <span className={styles.narrow}><TextLink truncate onClick={() => undefined}>src/features/mergeRequests/MergeRequestDetail.tsx</TextLink></span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Pressable</span>
        <Pressable className={styles.pressableCard} onClick={() => undefined}>MR 一覧を開く</Pressable>
        <Pressable className={styles.pressableCard} disabled onClick={() => undefined}>押せない</Pressable>
      </div>
    </div>
  )
}

/** ToggleGroup, Checkbox, Switch and RadioGroup, each chosen and not, enabled and disabled. */
export function ToggleSamples() {
  const [scheme, setScheme] = useState('light')
  const [mode, setMode] = useState('tree')
  const [layout, setLayout] = useState('unified')
  const [target, setTarget] = useState('gitlab.example.com')
  return (
    <div>
      <div className={styles.row}>
        <span className={styles.label}>ToggleGroup</span>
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
      <div className={styles.row}>
        <span className={styles.label}>Checkbox</span>
        <Checkbox checked label="ソースブランチを削除" onCheckedChange={() => undefined} />
        <Checkbox checked={false} label="コミットをスカッシュ" onCheckedChange={() => undefined} />
        <Checkbox checked disabled label="変更できない" onCheckedChange={() => undefined} />
        <Checkbox aria-label="下書きを選ぶ" checked={false} onCheckedChange={() => undefined} />
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Switch</span>
        <Switch checked label="自動で更新" onCheckedChange={() => undefined} />
        <Switch aria-label="アーカイブ済みを含める" checked={false} compact label="アーカイブ済み" onCheckedChange={() => undefined} />
        <Switch checked compact disabled label="参加中だけ" onCheckedChange={() => undefined} />
      </div>
      <div className={styles.row}>
        <span className={styles.label}>RadioGroup</span>
        <RadioGroup label="接続先" onValueChange={setTarget} value={target}>
          <Radio label="gitlab.example.com" value="gitlab.example.com" />
          <Radio label="gitlab.internal.example.org" value="gitlab.internal.example.org" />
          <Radio disabled label="選べない接続先" value="disabled" />
        </RadioGroup>
      </div>
    </div>
  )
}
