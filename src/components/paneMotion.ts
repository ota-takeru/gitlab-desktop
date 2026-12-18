import styles from './paneMotion.module.css'

/** Loading placeholders appear only after a short wait. */
export const delayedReveal = styles.delayedReveal
/** A screen or content that comes into view fades in. */
export const fadeIn = styles.fadeIn

/** The scrolling results of a list, dimmed while they are the previous page's; as a class name. */
export function paneResults(previous: boolean) {
  return previous ? `${styles.results} ${styles.previous}` : styles.results
}
