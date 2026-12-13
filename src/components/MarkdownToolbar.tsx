import ChecklistRoundedIcon from '../ui/icons/ChecklistRounded'
import CodeRoundedIcon from '../ui/icons/CodeRounded'
import FormatBoldRoundedIcon from '../ui/icons/FormatBoldRounded'
import FormatItalicRoundedIcon from '../ui/icons/FormatItalicRounded'
import FormatListBulletedRoundedIcon from '../ui/icons/FormatListBulletedRounded'
import FormatListNumberedRoundedIcon from '../ui/icons/FormatListNumberedRounded'
import FormatQuoteRoundedIcon from '../ui/icons/FormatQuoteRounded'
import GridOnRoundedIcon from '../ui/icons/GridOnRounded'
import InsertEmoticonRoundedIcon from '../ui/icons/InsertEmoticonRounded'
import LinkRoundedIcon from '../ui/icons/LinkRounded'
import StrikethroughSRoundedIcon from '../ui/icons/StrikethroughSRounded'
import TitleRoundedIcon from '../ui/icons/TitleRounded'
import { IconButton } from '../ui/IconButton'
import { Tooltip } from '../ui/Tooltip'
import type { ReactNode } from 'react'

import type { MessageKey } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import type { MarkdownFormat } from '../lib/markdownFormat'
import { EmojiPicker } from './EmojiPicker'
import { Row } from './Row'
import styles from './MarkdownToolbar.module.css'

/** The editor gives no reactions, so the picker marks none as given. */
const NO_EMOJI: ReadonlySet<string> = new Set()

const tools: { format: MarkdownFormat; icon: ReactNode; label: MessageKey; shortcut?: string }[] = [
  { format: 'heading', icon: <TitleRoundedIcon />, label: 'common.markdownToolbar.heading' },
  { format: 'bold', icon: <FormatBoldRoundedIcon />, label: 'common.markdownToolbar.bold', shortcut: 'Ctrl+B' },
  { format: 'italic', icon: <FormatItalicRoundedIcon />, label: 'common.markdownToolbar.italic', shortcut: 'Ctrl+I' },
  { format: 'strikethrough', icon: <StrikethroughSRoundedIcon />, label: 'common.markdownToolbar.strikethrough', shortcut: 'Ctrl+Shift+X' },
  { format: 'quote', icon: <FormatQuoteRoundedIcon />, label: 'common.markdownToolbar.quote' },
  { format: 'code', icon: <CodeRoundedIcon />, label: 'common.markdownToolbar.code' },
  { format: 'link', icon: <LinkRoundedIcon />, label: 'common.markdownToolbar.link' },
  { format: 'bulletList', icon: <FormatListBulletedRoundedIcon />, label: 'common.markdownToolbar.bulletList' },
  { format: 'numberedList', icon: <FormatListNumberedRoundedIcon />, label: 'common.markdownToolbar.numberedList' },
  { format: 'taskList', icon: <ChecklistRoundedIcon />, label: 'common.markdownToolbar.taskList' },
  { format: 'table', icon: <GridOnRoundedIcon />, label: 'common.markdownToolbar.table' },
]

/**
 * GitLab-style formatting buttons for a Markdown textarea, and one that opens an emoji picker at itself. `emoji` names
 * what the picker's emoji go into, for its dialog's name, and takes the chosen one.
 */
export function MarkdownToolbar({ disabled = false, emoji, onFormat }: { disabled?: boolean; emoji?: { label: string; onPick: (name: string) => void }; onFormat: (format: MarkdownFormat) => void }) {
  const t = useT()
  return (
    <Row aria-label={t('common.markdownToolbar.label')} role="toolbar" className={styles.toolbar}>
      {tools.map((tool) => (
        <Tooltip key={tool.format} content={tool.shortcut ? t('common.markdownToolbar.withShortcut', { label: t(tool.label), shortcut: tool.shortcut }) : t(tool.label)}>
          <span>
            <IconButton
              label={t('common.markdownToolbar.insert', { label: t(tool.label) })}
              disabled={disabled}
              onClick={() => onFormat(tool.format)}
              // Keep the textarea's selection while clicking.
              onMouseDown={(event) => event.preventDefault()}
            >{tool.icon}</IconButton>
          </span>
        </Tooltip>
      ))}
      {emoji ? <Tooltip content={t('common.markdownToolbar.emoji')}>
        <span>
          {/* The emoji goes in where the caret was, so the focus is left where the insertion put it. */}
          <EmojiPicker keepFocus label={emoji.label} mine={NO_EMOJI} onPick={emoji.onPick}>
            <IconButton
              label={t('common.markdownToolbar.insert', { label: t('common.markdownToolbar.emoji') })}
              disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
            ><InsertEmoticonRoundedIcon /></IconButton>
          </EmojiPicker>
        </span>
      </Tooltip> : null}
    </Row>
  )
}
