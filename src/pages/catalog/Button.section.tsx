import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import ArrowForwardRoundedIcon from '../../ui/icons/ArrowForwardRounded'
import { Button } from '../../ui/Button'
import { ButtonLink } from '../../ui/ButtonLink'
import shared from './samples.module.css'

export const id = 'button'
export const title = 'Button'
export const order = 20

/** The kinds and states of Button and ButtonLink. */
export function Samples() {
  const kinds = ['primary', 'secondary', 'plain', 'neutral'] as const
  return (
    <div>
      {kinds.map((kind) => (
        <div className={shared.row} key={kind}>
          <span className={shared.label}>{kind}</span>
          <Button kind={kind}>保存</Button>
          <Button icon={<RefreshRoundedIcon />} kind={kind}>再読み込み</Button>
          <Button compact kind={kind}>表示</Button>
          <Button disabled kind={kind}>保存</Button>
          {kind === 'neutral' ? null : <Button danger kind={kind}>削除</Button>}
        </div>
      ))}
      <div className={shared.row}>
        <span className={shared.label}>pressed</span>
        <Button kind="secondary" pressed>Blame</Button>
        <Button kind="secondary" pressed={false}>Blame</Button>
        <Button kind="neutral" pressed>説明</Button>
        <Button kind="neutral" pressed={false}>説明</Button>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>quiet, link</span>
        <Button kind="quiet">担当者: 未設定</Button>
        <ButtonLink endIcon={<ArrowForwardRoundedIcon />} href="#catalog" kind="secondary">開く</ButtonLink>
        <ButtonLink href="#catalog" kind="primary">設定を開く</ButtonLink>
      </div>
    </div>
  )
}
