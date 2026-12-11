import styles from './navItem.module.css'

/**
 * The look of a row of a navigation list, as a class name for a Pressable. Import it before the caller's own CSS
 * module, so the caller's class, of the same weight, comes later and changes what its row needs.
 */
export const navItem = styles.item
