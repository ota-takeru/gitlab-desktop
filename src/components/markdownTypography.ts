import prose from '../ui/prose.module.css'
import styles from './markdownTypography.module.css'

/** Typography for rendered Markdown and the rich editor at a text size, as a class name. */
export function markdownBody(size: 'body1' | 'body2') {
  const base = `${prose.markdown} ${styles.markdown}`
  return size === 'body1' ? `${base} ${prose.roomy} ${styles.roomy}` : base
}
