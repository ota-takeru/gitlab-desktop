import AddReactionOutlinedIcon from '../ui/icons/AddReactionOutlined'
import { ToggleChip } from '../ui/ToggleChip'
import { IconButton } from '../ui/IconButton'
import { Tooltip } from '../ui/Tooltip'
import { useState } from 'react'

import { useT } from '../i18n/useT'
import { applyOwnReaction, emojiForName, groupReactions, useEmojiCatalog } from '../lib/awardEmoji'
import type { AwardEmoji } from '../types/gitlab'
import { EmojiPicker } from './EmojiPicker'
import { textClass } from '../ui/textClass'
import { Row } from './Row'
import styles from './ReactionBar.module.css'

interface SendingReaction {
  name: string
  add: boolean
  /** The reactions shown when it was sent; once they change, GitLab's answer has arrived. */
  base: readonly AwardEmoji[]
  /** GitLab accepted it; it stays shown, no longer as being sent, until the reactions are read back. */
  accepted: boolean
}

/**
 * Emoji reactions under a comment or a description: one chip per emoji with
 * its count (the user's own selected; the names in the tooltip) and a button
 * that opens the emoji picker. A chip toggles the user's own reaction.
 */
export function ReactionBar({ awards, currentUserId, disabled = false, label, onToggle }: {
  awards: readonly AwardEmoji[]
  currentUserId: string
  disabled?: boolean
  /** What the reactions belong to, for the add button's accessible name. */
  label: string
  /** Resolves to whether GitLab accepted the change; until then the chip already shows it, and reverts if refused. */
  onToggle: (name: string, add: boolean) => Promise<boolean> | void
}) {
  const t = useT()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [sending, setSending] = useState<SendingReaction | null>(null)
  // Loaded here too, so reactions others gave with less common emoji display as emoji.
  const { catalog } = useEmojiCatalog()
  // The change shows at once, like GitLab's own page; the reactions read back from GitLab replace it.
  const pending = sending?.base === awards ? sending : null
  const shown = pending ? applyOwnReaction(awards, pending.name, pending.add, { id: currentUserId, name: t('common.reactions.you'), username: '' }) : awards
  const groups = groupReactions(shown, currentUserId)
  const mine = new Set(groups.filter((group) => group.mine).map((group) => group.name))
  const toggle = (name: string, add: boolean) => {
    const result = onToggle(name, add)
    if (!result) return
    setSending({ accepted: false, add, base: awards, name })
    void result.then((accepted) => setSending((current) => accepted && current ? { ...current, accepted } : null), () => setSending(null))
  }
  const choose = (name: string) => {
    setAnchor(null)
    toggle(name, !mine.has(name))
  }
  return <Row className={styles.reactions}>
    {groups.map((group) => {
      const emoji = emojiForName(group.name, catalog)
      const names = group.users.map((user) => user.name).join(t('common.list.separator'))
      // The body type at the chip's weight: medium while pressed, regular otherwise (chipLook).
      const chipText = textClass('body', { weight: group.mine ? 'medium' : 'regular' })
      const isSending = pending?.name === group.name && !pending.accepted
      return <Tooltip describes key={group.name} content={group.mine ? t('common.reactions.clickToRemove', { names }) : t('common.reactions.clickToAdd', { names })}>
        <ToggleChip
          aria-label={t('common.reactions.chip', { emoji, count: group.users.length })}
          busy={isSending}
          disabled={disabled}
          label={<>
            {/* A custom emoji without a glyph stays as its `:name:` text, at text size. */}
            <span aria-hidden className={emoji.startsWith(':') ? chipText : styles.emoji}>{emoji}</span>
            <span aria-hidden className={`${chipText} ${styles.count}`}>{group.users.length}</span>
          </>}
          onPressedChange={(pressed) => toggle(group.name, pressed)}
          pressed={group.mine}
          reaction
        />
      </Tooltip>
    })}
    <Tooltip content={t('common.reactions.add')}>
      <span>
        <IconButton aria-haspopup="dialog" label={t('common.reactions.addTo', { label })} disabled={disabled} onClick={(event) => setAnchor(event.currentTarget)}>
          <AddReactionOutlinedIcon fontSize="small" />
        </IconButton>
      </span>
    </Tooltip>
    <EmojiPicker anchor={anchor} label={label} mine={mine} onClose={() => setAnchor(null)} onPick={choose} />
  </Row>
}
