import { Button as BaseButton } from '@base-ui/react/button'
import { useRender } from '@base-ui/react/use-render'
import type { ComponentPropsWithRef, KeyboardEvent, MouseEvent, MouseEventHandler, ReactElement, SyntheticEvent } from 'react'
import { chipLook, chipStyles, type ChipTone } from './chipLook'
import CancelRoundedIcon from './icons/CancelRounded'
import { frame } from './lines'
import styles from './Tag.module.css'

export type TagTone = ChipTone

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'children' | 'color' | 'onClick' | 'style'>

export interface TagProps extends NativeProps {
  children: string | number
  /** Before the label: the shape of a state, so it never reads by colour alone. */
  icon?: ReactElement
  tone?: TagTone
  /** Filled with the tone's colour instead of outlined. */
  variant?: 'outline' | 'solid'
  /** The label in the code font, for a SHA or a search term. */
  mono?: boolean
}

type Press = MouseEventHandler<HTMLElement>

export type ChipProps = TagProps & { disabled?: boolean } & ({
  onClick: Press
  onRemove?: undefined
  removeRender?: undefined
  removeLabel?: undefined
} | {
  onClick?: Press
  /** The remove button's name. */
  removeLabel: string
} & ({ onRemove: (event: SyntheticEvent) => void; removeRender?: undefined } | { onRemove?: undefined; removeRender: ReactElement }))

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

function tagContent(label: string | number, icon?: ReactElement, wrap?: boolean) {
  return <>
    {icon ? <span className={chipStyles.icon}>{icon}</span> : null}
    <span className={join(chipStyles.label, wrap && styles.wrapLabel, typeof label === 'number' && chipStyles.number)}>{label}</span>
  </>
}

function tagLook(filled: boolean, pressable: boolean, mono?: boolean, wrap?: boolean, className?: string) {
  return chipLook(filled && !wrap, pressable, mono && styles.mono, wrap && styles.wrap, wrap && frame({ tone: 'strong' }), className)
}

export function Tag({ children, icon, tone = 'neutral', variant, mono, className, ...props }: TagProps) {
  return <div className={tagLook(variant === 'solid', false, mono, false, className)} data-tone={tone} data-tag="" {...props}>
    {tagContent(children, icon)}
  </div>
}

export function Chip(props: ChipProps) {
  return <ChipControl {...props} />
}

/** A removable comment target, whose path can wrap onto multiple lines. */
export function TargetChip(props: { children: string; disabled?: boolean; onRemove: (event: SyntheticEvent) => void; removeLabel: string }) {
  return <ChipControl {...props} target />
}

function ChipControl({ children, icon, tone = 'neutral', variant, mono, target = false, onClick, disabled, onRemove, removeRender, removeLabel, onKeyDown, className, ...props }: ChipProps & { target?: boolean }) {
  const removable = onRemove !== undefined || removeRender !== undefined
  const filled = variant === 'solid'
  const names = tagLook(filled, onClick !== undefined, mono, target, className)
  const remove = useRender({
    enabled: removable,
    render: removeRender ?? <button type="button" />,
    props: {
      'aria-label': removeLabel,
      className: join(styles.remove, tone === 'neutral' && styles.neutralRemove, filled && !target && styles.filledRemove),
      disabled,
      onClick: onRemove ? (event: MouseEvent) => { event.stopPropagation(); onRemove(event) } : undefined,
      children: <CancelRoundedIcon aria-hidden />,
    },
  })
  const content = tagContent(children, icon, target)
  if (removable) {
    // The tag itself is no control: a pressable one's label is a button, and the remove button sits beside it.
    const keyDown = (event: KeyboardEvent<HTMLElement>) => {
      if (onRemove && (event.key === 'Backspace' || event.key === 'Delete')) {
        event.preventDefault()
        onRemove(event)
      }
    }
    return (
      <div className={names} data-tone={tone} data-disabled={disabled ? '' : undefined} data-tag="" onKeyDown={onKeyDown} {...props}>
        {onClick === undefined ? content : <BaseButton className={styles.press} disabled={disabled} onClick={onClick} onKeyDown={keyDown}>{content}</BaseButton>}
        {remove}
      </div>
    )
  }
  return (
    <BaseButton
      className={names}
      data-tone={tone}
      data-tag=""
      disabled={disabled}
      nativeButton={false}
      onClick={onClick}
      onKeyDown={onKeyDown ? (event) => onKeyDown(event as unknown as KeyboardEvent<HTMLDivElement>) : undefined}
      render={<div />}
      {...(props as Omit<ComponentPropsWithRef<typeof BaseButton>, 'render'>)}
    >
      {content}
    </BaseButton>
  )
}
