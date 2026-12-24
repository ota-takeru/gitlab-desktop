import type { SyntaxToken } from '../lib/syntaxHighlight'
import styles from './syntaxColors.module.css'

/** Colours the tokens inside it (`tokenClass`), in diffs, file views and the code blocks of Markdown. */
export const syntaxColors = styles.syntax

export function tokenClass({ className }: SyntaxToken): string | undefined {
  return className && (styles[className] ?? styles[className.split(' ', 1)[0]])
}
