import { useRef } from 'react'
import { IconButton, type IconButtonProps } from './IconButton'
import { Tooltip } from './Tooltip'

export interface FileButtonProps extends Pick<IconButtonProps, 'children' | 'disabled' | 'label' | 'tooltip'> {
  inputLabel: string
  onSelect: (file: File) => void
}

export function FileButton({ children, disabled, inputLabel, label, onSelect, tooltip }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null)
  // Keep the tooltip on the wrapper so the reason for a disabled button is still available.
  const trigger = (
    <span>
      <IconButton label={label} disabled={disabled} onClick={() => input.current?.click()}>{children}</IconButton>
      <input aria-label={inputLabel} disabled={disabled} hidden ref={input} type="file" onChange={(event) => {
        const file = event.currentTarget.files?.[0]
        // The reader may choose the same file again after a failed upload.
        event.currentTarget.value = ''
        if (file) onSelect(file)
      }} />
    </span>
  )
  return tooltip === undefined ? trigger : <Tooltip content={tooltip === true ? label : tooltip}>{trigger}</Tooltip>
}
