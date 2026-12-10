import styles from './markdownBody.module.css'

/** Typography for rendered Markdown and the rich editor at a text size, as a class name. */
export function markdownBody(size: 'body1' | 'body2') {
  return size === 'body1' ? `${styles.markdown} ${styles.roomy}` : styles.markdown
}
