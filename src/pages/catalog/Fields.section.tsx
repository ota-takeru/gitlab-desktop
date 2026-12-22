import iconStyles from '../../ui/icon.module.css'
import KeyboardReturnRoundedIcon from '../../ui/icons/KeyboardReturnRounded'
import ReplyRoundedIcon from '../../ui/icons/ReplyRounded'
import SearchRoundedIcon from '../../ui/icons/SearchRounded'
import { useState } from 'react'
import { Field, FieldDescription, FieldError, FieldLabel } from '../../ui/Field'
import { FieldButton } from '../../ui/FieldButton'
import { IconButton } from '../../ui/IconButton'
import { Input } from '../../ui/Input'
import { EditorTextArea, TextArea } from '../../ui/TextArea'
import shared from './samples.module.css'
import styles from './Fields.section.module.css'

export const id = 'fields'
export const title = 'Field, Input, TextArea and FieldButton'
export const order = 70

/** Input in its sizes and with its adornments, Field with a description and an error, text areas, and the button that looks like an empty input. */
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
        <Input aria-label="sm の大きさ" placeholder="sm 28px" size="sm" />
        <Input aria-label="無効" disabled placeholder="無効" />
        <Input aria-label="検索" leading={<SearchRoundedIcon className={iconStyles.lg} />} placeholder="検索" trailing={<IconButton label="検索する" type="submit"><KeyboardReturnRoundedIcon /></IconButton>} />
      </div>
      <div className={`${shared.row} ${styles.fields}`}>
        <span className={shared.label}>Field</span>
        <Field><FieldLabel>GitLab URL</FieldLabel><Input onValueChange={setUrl} value={url} /><FieldDescription>https:// から始まる URL</FieldDescription></Field>
        <Field invalid><FieldLabel>アクセストークン</FieldLabel><Input type="password" value="" onValueChange={() => undefined} /><FieldError>トークンを入力してください</FieldError></Field>
        <Field><FieldLabel>更新日（から）</FieldLabel><Input onValueChange={setDate} type="date" value={date} /></Field>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>TextArea</span>
        <Field><FieldLabel>マージコミットのメッセージ</FieldLabel><TextArea minRows={2} onValueChange={setComment} value={comment} /></Field>
        <div className={styles.bare}><EditorTextArea aria-label="コメント" minRows={2} placeholder="枠なし（エディターの中）" value="" onValueChange={() => undefined} /></div>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>FieldButton</span>
        <FieldButton icon={<ReplyRoundedIcon />} onClick={() => undefined}>返信</FieldButton>
        <FieldButton disabled icon={<ReplyRoundedIcon />} onClick={() => undefined}>無効</FieldButton>
      </div>
    </div>
  )
}
