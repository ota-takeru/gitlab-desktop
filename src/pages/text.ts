import styles from './text.module.css'

type Variant = 'body1' | 'body2' | 'caption' | 'h1' | 'h2' | 'h3' | 'subtitle1' | 'overline'
type Tone = 'muted' | 'primary' | 'disabled'

/** The class names of a development page's text: a Typography variant of the theme, with a tone and noWrap's cut. */
export function text(variant: Variant, ...extras: (Tone | 'truncate' | false | undefined)[]) {
  return [styles.text, styles[variant], ...extras.filter(Boolean).map((name) => styles[name as string])].join(' ')
}
