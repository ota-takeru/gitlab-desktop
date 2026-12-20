// The classes of the chip look that Tag, CountBadge and ToggleChip share (chipLook.module.css).
import styles from './chipLook.module.css'

export type ChipTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'merged'

export const chipStyles = styles

/** The class names of a chip in a tone, outlined or filled. */
export function chipLook(filled: boolean, pressable: boolean, ...more: (string | false | undefined)[]) {
  return [styles.root, filled ? styles.filled : styles.outlined, pressable && styles.pressable, ...more].filter(Boolean).join(' ')
}
