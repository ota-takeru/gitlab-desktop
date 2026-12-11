// The classes of the chip look that Tag, CountBadge and ToggleChip share (chipLook.module.css).
import styles from './chipLook.module.css'

export type ChipTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info' | 'merged'

export const chipStyles = styles

/** The class names of a chip in a tone, outlined or filled. */
export function chipLook(tone: ChipTone, filled: boolean, pressable: boolean, ...more: (string | false | undefined)[]) {
  return [styles.root, filled ? styles.filled : styles.outlined, styles[tone], pressable && styles.pressable, ...more].filter(Boolean).join(' ')
}
