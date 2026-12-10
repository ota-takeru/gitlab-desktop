import MuiIconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import type { ComponentPropsWithRef, ReactNode } from 'react'

/*
 * A button that shows only an icon (docs/base-ui-target-api.md, IconButton). For now it is MUI's IconButton
 * inside (D4 of docs/base-ui-migration.md): this step changes the call sites, s2-actions-internals the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'aria-pressed' | 'children' | 'color' | 'style' | 'type'>

export interface IconButtonProps extends NativeProps {
  /** The button's name, its `aria-label`. */
  label: string
  /** The icon. */
  children: ReactNode
  /** A tooltip; `true` shows the label. */
  tooltip?: ReactNode | true
  tone?: 'primary'
  /** Sets `aria-pressed`, for a button that toggles. */
  pressed?: boolean
  /** Pulls the button out by its own inset, toward that end of a field's adornment. */
  edge?: 'start' | 'end'
  /** 24 px with a 16 px icon, for a caption row or a tab. */
  compact?: boolean
  /** Raised over the content beneath it, with a frame and a shadow. */
  floating?: boolean
  type?: 'button' | 'submit'
  /** Makes the button open the file picker: the props of its hidden file input. */
  fileInput?: Omit<ComponentPropsWithRef<'input'>, 'hidden' | 'type'>
}

const compactSx = { fontSize: 16, height: 24, width: 24, '--edge-inset': '4px' }
// grid-exempt: a floating button sits over the content, placed by its caller, so its frame moves no row.
const floatingSx = { bgcolor: 'surface.raised', border: 1, borderColor: 'divider', boxShadow: 2, '&:hover': { bgcolor: 'surface.raised' } }

export function IconButton({ label, tooltip, tone, pressed, compact, floating, fileInput, children, ...props }: IconButtonProps) {
  const button = (
    <MuiIconButton aria-label={label} aria-pressed={pressed} color={tone ?? 'default'} component={fileInput ? 'label' : 'button'} sx={compact ? compactSx : floating ? floatingSx : undefined} {...props}>
      {children}
      {fileInput ? <input hidden type="file" {...fileInput} /> : null}
    </MuiIconButton>
  )
  return tooltip === undefined ? button : <Tooltip title={tooltip === true ? label : tooltip}>{button}</Tooltip>
}
