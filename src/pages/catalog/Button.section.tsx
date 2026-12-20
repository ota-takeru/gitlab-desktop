import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import ArrowForwardRoundedIcon from '../../ui/icons/ArrowForwardRounded'
import { Button } from '../../ui/Button'
import { ButtonLink } from '../../ui/ButtonLink'
import shared from './samples.module.css'

export const id = 'button'
export const title = 'Button'
export const order = 20

/** The variants and states of Button and ButtonLink. */
export function Samples() {
  const variants = ['solid', 'outline', 'ghost', 'text'] as const
  return (
    <div>
      {variants.map((variant) => (
        <div className={shared.row} key={variant}>
          <span className={shared.label}>{variant}</span>
          <Button variant={variant}>保存</Button>
          <Button icon={<RefreshRoundedIcon />} variant={variant}>再読み込み</Button>
          <Button size="sm" variant={variant}>表示</Button>
          <Button disabled variant={variant}>保存</Button>
          <Button tone="danger" variant={variant}>削除</Button>
        </div>
      ))}
      <div className={shared.row}>
        <span className={shared.label}>pressed</span>
        <Button variant="outline" pressed>Blame</Button>
        <Button variant="outline" pressed={false}>Blame</Button>
        <Button tone="neutral" pressed>説明</Button>
        <Button tone="neutral" pressed={false}>説明</Button>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>text, link</span>
        <Button variant="text" size="sm">担当者: 未設定</Button>
        <ButtonLink endIcon={<ArrowForwardRoundedIcon />} href="#catalog" variant="outline">開く</ButtonLink>
        <ButtonLink href="#catalog" variant="solid">設定を開く</ButtonLink>
      </div>
    </div>
  )
}
