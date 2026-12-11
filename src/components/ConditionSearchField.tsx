import CancelRoundedIcon from '../ui/icons/CancelRounded'
import KeyboardReturnRoundedIcon from '../ui/icons/KeyboardReturnRounded'
import SearchRoundedIcon from '../ui/icons/SearchRounded'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import { IconButton } from '../ui/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import TextField from '@mui/material/TextField'
import { useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent, MouseEvent, RefObject } from 'react'

import { Menu, MenuGroupLabel, MenuItem, MenuPopup } from '../ui/Menu'

/** An applied condition, shown as a tag in the field: the tag opens its editor, ✕ removes it. */
export interface ConditionTag {
  key: string
  label: string
  code?: boolean
  onOpen?: (event: MouseEvent<HTMLElement>) => void
  /** Without it the tag is fixed, such as the list's own project, and neutral in colour. */
  onRemove?: () => void
  removeLabel?: string
}

/** Conditions that can be added, listed when the field is clicked or on Down. */
interface ConditionMenu<Kind extends string> {
  id: string
  label: string
  title: string
  options: readonly { kind: Kind; label: string }[]
  onChoose: (kind: Kind, anchor: HTMLElement) => void
}

interface ConditionSearchFieldProps<Kind extends string> {
  appliedLabel?: string
  inputRef: RefObject<HTMLInputElement | null>
  label: string
  /** Without it the field is a plain search box. */
  menu?: ConditionMenu<Kind>
  onChange: (value: string) => void
  placeholder: string
  readOnly?: boolean
  submitLabel: string
  submitTooltip: string
  tags?: readonly ConditionTag[]
  value: string
}

/** The search field of a list: a word, applied conditions as tags inside it, and a menu of conditions to add. Goes inside the list's form. */
export function ConditionSearchField<Kind extends string>({ appliedLabel, inputRef, label, menu, onChange, placeholder, readOnly, submitLabel, submitTooltip, tags = [], value }: ConditionSearchFieldProps<Kind>) {
  const fieldRef = useRef<HTMLDivElement>(null)
  // Whether the options are open, and whether the keyboard opened them, which moves the focus into them.
  const [opened, setOpened] = useState<{ keyboard: boolean } | null>(null)
  const open = (keyboard: boolean) => {
    if (fieldRef.current && menu?.options.length) setOpened({ keyboard })
  }
  // The options close when focus leaves both the field and the options.
  const closeOnBlur = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null
    if (next && (fieldRef.current?.contains(next) || (menu && document.getElementById(menu.id)?.contains(next)))) return
    setOpened(null)
  }
  return <>
    <TextField
      fullWidth
      inputRef={inputRef}
      onChange={(event) => {
        setOpened(null)
        onChange(event.target.value)
      }}
      placeholder={placeholder}
      ref={fieldRef}
      slotProps={{
        htmlInput: menu ? {
          // A text field that opens the conditions menu; as a combobox its open state may be announced.
          role: 'combobox',
          'aria-controls': opened ? menu.id : undefined,
          'aria-expanded': Boolean(opened),
          'aria-haspopup': 'menu',
          'aria-label': label,
          readOnly,
          onBlur: closeOnBlur,
          onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              open(true)
            } else if (event.key === 'Escape') setOpened(null)
          },
        } : { 'aria-label': label },
        input: {
          // Clicking the field, but not a tag in it, lists the conditions that can be added.
          onClick: menu ? (event) => { if (!(event.target as Element).closest('.MuiChip-root, button')) open(false) } : undefined,
          startAdornment: <>
            <InputAdornment position="start"><SearchRoundedIcon sx={{ color: 'text.secondary', fontSize: 18 }} /></InputAdornment>
            {tags.length ? <Box aria-label={appliedLabel} role="group" sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 0.5, maxWidth: '100%', mr: 0.5, py: 0.5 }}>
              {tags.map((tag) => <Chip color={tag.onRemove ? 'primary' : 'default'} deleteIcon={tag.onRemove ? <CancelRoundedIcon aria-label={tag.removeLabel} /> : undefined} key={tag.key} label={tag.label} onClick={tag.onOpen} onDelete={tag.onRemove} size="small" sx={{ fontFamily: tag.code ? 'code.fontFamily' : undefined, maxWidth: '100%' }} variant="outlined" />)}
            </Box> : null}
          </>,
          endAdornment: <InputAdornment position="end"><IconButton label={submitLabel} edge="end" type="submit" tooltip={submitTooltip}><KeyboardReturnRoundedIcon /></IconButton></InputAdornment>,
          sx: { flexWrap: 'wrap', '& .MuiInputBase-input': { flex: 1, minWidth: 160, width: 'auto' } },
        },
      }}
      value={value}
    />
    {menu ? <Menu modal={false} onOpenChange={(next) => { if (!next) setOpened(null) }} open={Boolean(opened)}>
      <MenuPopup anchor={fieldRef} finalFocus={inputRef} id={menu.id} initialFocus={opened?.keyboard} label={menu.label} width="anchor">
        <MenuGroupLabel>{menu.title}</MenuGroupLabel>
        {menu.options.map(({ kind, label: optionLabel }) => <MenuItem key={kind} onClick={() => {
          if (fieldRef.current) menu.onChoose(kind, fieldRef.current)
        }}>{optionLabel}</MenuItem>)}
      </MenuPopup>
    </Menu> : null}
  </>
}
