import { cssVars } from '../ui/cssVars'
import { useEffect, useState, useSyncExternalStore, type ComponentProps } from 'react'

import { useT } from '../i18n/useT'
import { finishedMermaidDiagram, renderMermaidDiagram } from '../lib/mermaidDiagram'
import { grid } from '../tokens'
import { markdownCode, markdownNote } from '../ui/markdownParts'
import styles from './MarkdownMermaid.module.css'

/** Whether the dark theme is on: data-theme on the root element, which App keeps up to date. */
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}
const isDark = () => document.documentElement.dataset.theme === 'dark'

/** Draws a Mermaid block. Its source stays on screen until the diagram is ready, and if it cannot be drawn. */
export function MarkdownMermaid({ source, ...blockProps }: { source: string } & ComponentProps<'pre'>) {
  const dark = useSyncExternalStore(subscribeTheme, isDark)
  const t = useT()
  const [image, setImage] = useState(() => finishedMermaidDiagram(source, dark))
  const [rest, setRest] = useState(0)
  useEffect(() => {
    let current = true
    void renderMermaidDiagram(source, dark).then((rendered) => {
      if (current) setImage(rendered)
    })
    return () => { current = false }
  }, [dark, source])
  // A wide diagram scrolls by itself at its full size, because shrinking it to fit makes its text unreadable.
  if (image) {
    return <div {...blockProps as ComponentProps<'div'>} className={styles.diagram} data-mermaid-diagram style={cssVars({ '--grid-rest': `${rest}px` })}>
      <img className={styles.image} alt={source} onLoad={(event) => { const { height } = event.currentTarget; setRest(Math.ceil(height / grid) * grid - height) }} src={image} />
    </div>
  }
  return <>
    {image === null ? <div className={markdownNote}>{t('common.richMarkdown.diagramUnavailable')}</div> : null}
    <pre {...blockProps}><code className={markdownCode}>{source}</code></pre>
  </>
}
