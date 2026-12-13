import { useLayoutEffect } from 'react'
import styles from './Field.module.css'
import { useField, type FrameParts } from './fieldParts'

/*
 * The frame's line, which a control draws as the last child of its frame (Field.module.css .frame, which is
 * positioned). It opens a gap for the Field's label while the label sits on it, as MUI's notched outline did, and
 * tells the Field how the frame sits (src/ui/fieldParts.ts, FrameParts).
 */
export function FieldOutline({ fill, block, pinned, disabled }: FrameParts) {
  const field = useField()
  const setFrame = field?.setFrame
  useLayoutEffect(() => { setFrame?.({ fill, block, pinned, disabled }) }, [setFrame, fill, block, pinned, disabled])
  return (
    <fieldset aria-hidden className={styles.outline}>
      <legend className={styles.legend}>{field?.label === undefined ? null : <span>{field.label}</span>}</legend>
    </fieldset>
  )
}
