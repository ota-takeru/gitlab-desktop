import { useState } from 'react'
import { Combobox } from '../../ui/Combobox'
import { Field, FieldLabel } from '../../ui/Field'
import { Select, SelectItem } from '../../ui/Select'
import shared from './samples.module.css'
import styles from './Selects.section.module.css'

export const id = 'selects'
export const title = 'Select and Combobox'
export const order = 71

interface Person {
  id: string
  name: string
}

const people: Person[] = [{ id: '1', name: '検証ユーザー @sample' }, { id: '2', name: 'レビュアー @reviewer' }]

/** Select framed, with items in the code font, as a pill, dense and disabled; Combobox with one value, with chips and disabled. */
export function Samples() {
  const [language, setLanguage] = useState('ja')
  const [branch, setBranch] = useState('main')
  const [order, setOrder] = useState('updated_at')
  const [assignee, setAssignee] = useState<Person | null>(people[0])
  const [reviewers, setReviewers] = useState<Person[]>(people)
  return (
    <div className={styles.rows}>
      <div className={shared.row}>
        <span className={shared.label}>Select</span>
        <Field className={styles.select}><FieldLabel>表示言語</FieldLabel><Select onValueChange={setLanguage} value={language}>
          <SelectItem value="ja">日本語</SelectItem>
          <SelectItem value="en">English</SelectItem>
        </Select></Field>
        <Select label="ブランチ" onValueChange={setBranch} value={branch}>
          <SelectItem mono value="main">main</SelectItem>
          <SelectItem mono value="develop">develop</SelectItem>
        </Select>
        <Select appearance="pill" label="並び順" onValueChange={setOrder} value={order}>
          <SelectItem value="updated_at">更新日</SelectItem>
          <SelectItem value="created_at">作成日</SelectItem>
        </Select>
        <Select label="dense" onValueChange={setOrder} size="dense" value={order}>
          <SelectItem value="updated_at">更新日</SelectItem>
          <SelectItem value="created_at">作成日</SelectItem>
        </Select>
        <Select disabled label="無効" onValueChange={setOrder} value={order}>
          <SelectItem value="updated_at">更新日</SelectItem>
          <SelectItem value="created_at">作成日</SelectItem>
        </Select>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>Combobox</span>
        <Field className={styles.combobox}><FieldLabel>担当者</FieldLabel><Combobox<Person> isItemEqualToValue={(item, value) => item.id === value.id} itemToString={(person) => person.name} items={people} onValueChange={setAssignee} value={assignee} /></Field>
        <Field className={styles.combobox}><FieldLabel>レビュアー</FieldLabel><Combobox<Person> isItemEqualToValue={(item, value) => item.id === value.id} itemToString={(person) => person.name} items={people} multiple onValueChange={setReviewers} value={reviewers} /></Field>
        <Field className={styles.combobox}><FieldLabel>無効</FieldLabel><Combobox<Person> disabled itemToString={(person) => person.name} items={people} onValueChange={() => undefined} placeholder="接続後に選べます" value={null} /></Field>
      </div>
    </div>
  )
}
