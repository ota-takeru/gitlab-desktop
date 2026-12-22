import ThumbUpOutlinedIcon from '../ui/icons/ThumbUpOutlined'
import ThumbUpRoundedIcon from '../ui/icons/ThumbUpRounded'

import { useT } from '../i18n/useT'
import { StateIcon } from './StateIcon'

/** Who approved an MR: how many people, and whether the user is one of them. */
export interface Approval { byMe: boolean; count: number }

/**
 * An MR's approval as a thumb: filled when the user is among those who approved, green once anyone has.
 * The count is everyone's; without it (`iconOnly`) the name says it.
 */
export function ApprovalIcon({ approval, iconOnly = false }: { approval: Approval; iconOnly?: boolean }) {
  const t = useT()
  const { byMe, count } = approval
  const shownCount = iconOnly ? undefined : count
  if (count === 0) return <StateIcon count={shownCount} icon={<ThumbUpOutlinedIcon />} label={t('mrList.approval.none')} />
  const label = !byMe ? t('mrList.approval.count', { count }) : iconOnly ? t('mrList.approval.countWithMe', { count }) : t('mrList.approval.byMe')
  return <StateIcon count={shownCount} icon={byMe ? <ThumbUpRoundedIcon /> : <ThumbUpOutlinedIcon />} label={label} tone="success" />
}
