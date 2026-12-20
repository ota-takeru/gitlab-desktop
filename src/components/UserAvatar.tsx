import { cssVars } from '../ui/cssVars'
import { textClass } from '../ui/textClass'
import styles from './UserAvatar.module.css'

/** The avatar tones of the tokens (src/tokens.ts avatar), one class each. */
const tones = [styles.tone1, styles.tone2, styles.tone3, styles.tone4]

/**
 * User avatar. Shows the GitLab image when `src` is available and otherwise an
 * initial whose tone is derived from the user id, so a person keeps one color.
 * The tone is a quiet tint behind the letter rather than a solid disc.
 */
export function UserAvatar({ id, name, size = 28, src }: { id: string; name: string; size?: number; src?: string | null }) {
  if (src) {
    return <img alt="" aria-hidden className={styles.image} src={src} style={cssVars({ '--avatar-size': `${size}px` })} />
  }
  const hash = Array.from(id).reduce((sum, char) => sum + char.charCodeAt(0), 0)
  const initial = Array.from(name.trim() || '?')[0].toUpperCase()
  // The letter takes a text size that fits the circle instead of a size computed from it.
  const text = textClass(size <= 20 ? 'iconCount' : size <= 28 ? 'meta' : 'body', { weight: 'bold' })
  return (
    // The letter is drawn from `data-initial`, so it never becomes part of a surrounding control's name.
    // Avatar tones are quiet tints that never read as a state colour.
    <div aria-hidden className={`${styles.initial} ${tones[hash % tones.length]} ${text}`} data-initial={initial} style={cssVars({ '--avatar-size': `${size}px` })} />
  )
}
