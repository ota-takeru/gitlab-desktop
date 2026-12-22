import styles from './HtmlPreview.module.css'

/**
 * A file's own HTML in a sandbox without scripts, same-origin access, forms or navigation of the app.
 * The frame also keeps the app's CSP, so remote images, stylesheets and scripts are not loaded.
 */
export function HtmlPreview({ content, title }: { content: string; title: string }) {
  return <iframe className={styles.html} sandbox="" srcDoc={content} title={title} />
}
