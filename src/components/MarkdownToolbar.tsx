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
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import type { ReactNode } from 'react'

import type { MessageKey } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import type { MarkdownFormat } from '../lib/markdownFormat'
import { Row } from './Row'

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

/** GitLab-style formatting buttons for a Markdown textarea, and one that opens an emoji picker at itself. */
export function MarkdownToolbar({ disabled = false, onEmoji, onFormat }: { disabled?: boolean; onEmoji?: (anchor: HTMLElement) => void; onFormat: (format: MarkdownFormat) => void }) {
  const t = useT()
  return (
    <Row aria-label={t('common.markdownToolbar.label')} role="toolbar" sx={{ columnGap: 0.25, flexWrap: 'wrap', rowGap: 0.5 }}>
      {tools.map((tool) => (
        <Tooltip key={tool.format} title={tool.shortcut ? t('common.markdownToolbar.withShortcut', { label: t(tool.label), shortcut: tool.shortcut }) : t(tool.label)}>
          <span>
            <IconButton
              aria-label={t('common.markdownToolbar.insert', { label: t(tool.label) })}
              disabled={disabled}
              onClick={() => onFormat(tool.format)}
              // Keep the textarea's selection while clicking.
              onMouseDown={(event) => event.preventDefault()}
              size="small"
            >{tool.icon}</IconButton>
          </span>
        </Tooltip>
      ))}
      {onEmoji ? <Tooltip title={t('common.markdownToolbar.emoji')}>
        <span>
          <IconButton
            aria-haspopup="dialog"
            aria-label={t('common.markdownToolbar.insert', { label: t('common.markdownToolbar.emoji') })}
            disabled={disabled}
            onClick={(event) => onEmoji(event.currentTarget)}
            onMouseDown={(event) => event.preventDefault()}
            size="small"
          ><InsertEmoticonRoundedIcon /></IconButton>
        </span>
      </Tooltip> : null}
    </Row>
  )
}
