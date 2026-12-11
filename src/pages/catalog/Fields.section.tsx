import KeyboardReturnRoundedIcon from '../../ui/icons/KeyboardReturnRounded'
import SearchRoundedIcon from '../../ui/icons/SearchRounded'
import { useState } from 'react'
import { Field } from '../../ui/Field'
import { IconButton } from '../../ui/IconButton'
import { Input } from '../../ui/Input'
import { TextArea } from '../../ui/TextArea'
import shared from './samples.module.css'
import styles from './Fields.section.module.css'

export const id = 'fields'
export const title = 'Field, Input and TextArea'
export const order = 70

/** Input in its sizes and with its adornments, Field with a description and an error, and TextArea framed and bare. */
export function Samples() {
  const [word, setWord] = useState('')
  const [url, setUrl] = useState('https://gitlab.example.com')
  const [date, setDate] = useState('2026-12-01')
  const [comment, setComment] = useState('変更点を確認しました。')
  return (
    <div className={styles.rows}>
      <div className={shared.row}>
        <span className={shared.label}>Input</span>
        <Input aria-label="既定の大きさ" onValueChange={setWord} placeholder="既定 32px" value={word} />
        <Input aria-label="dense の大きさ" placeholder="dense 28px" size="dense" />
        <Input aria-label="無効" disabled placeholder="無効" />
        <Input aria-label="検索" leading={<SearchRoundedIcon fontSize="small" />} placeholder="検索" trailing={<IconButton edge="end" label="検索する" type="submit"><KeyboardReturnRoundedIcon /></IconButton>} />
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Field</span>
        <Field description="https:// から始まる URL" label="GitLab URL"><Input onValueChange={setUrl} value={url} /></Field>
        <Field error="トークンを入力してください" label="アクセストークン"><Input type="password" value="" onValueChange={() => undefined} /></Field>
        <Field label="更新日（から）"><Input onValueChange={setDate} type="date" value={date} /></Field>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>TextArea</span>
        <Field label="マージコミットのメッセージ"><TextArea minRows={2} onValueChange={setComment} value={comment} /></Field>
        <div className={styles.bare}><TextArea appearance="bare" aria-label="コメント" fill minRows={2} placeholder="枠なし（エディターの中）" value="" onValueChange={() => undefined} /></div>
      </div>
    </div>
  )
}
