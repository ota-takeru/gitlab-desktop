import { useContext } from 'react'

import { useT } from '../../i18n/useT'
import { changeMarkerType } from '../../ui/changeMarkerType'
import styles from './ChangeMarker.module.css'
import { canShowOrigin, LineOriginContext, originTarget } from './lineOriginTarget'

export type ChangeMarkerKind = 'add' | 'remove'

/**
 * A compact UI badge for changed lines, styled apart from rendered Markdown so it is not read as document text; `quiet`
 * beside that text. It stands for the line numbers there, so it shows the lines' origin when pressed, as they do.
 */
export function ChangeMarker({ firstLine, kind, lastLine, quiet = false, title }: { firstLine: number; kind: ChangeMarkerKind; lastLine: number; quiet?: boolean; title: string }) {
  const range = firstLine === lastLine ? `L${firstLine}` : `L${firstLine}–${lastLine}`
  const t = useT()
  const origin = useContext(LineOriginContext)
  const className = `${markerClass} ${quiet ? styles.quiet : styles[kind]}`
  const text = <><span>{kind === 'remove' ? '−' : '+'}</span><span>{range}</span></>
  const removed = kind === 'remove'
  const side = removed ? 'old' : 'new'
  if (!origin || !canShowOrigin(origin.sides, side)) return <span aria-hidden className={className} title={title}>{text}</span>
  const lines = firstLine === lastLine ? String(firstLine) : t('review.lineRange', { end: String(lastLine), start: String(firstLine) })
  const label = t(removed ? 'review.origin.titleOld' : 'review.origin.title', { lines })
  const { marked } = origin
  const shown = marked?.side === side && marked.range.start <= lastLine && marked.range.end >= firstLine
  // The lines the diff adds are grouped by the diff itself.
  return <button aria-current={shown ? 'true' : undefined} aria-label={label} className={`${className} ${styles.action}`} data-marked={shown ? 'true' : undefined} title={label} type="button" {...originTarget(side, firstLine, removed ? lastLine : undefined)}>{text}</button>
}

const markerClass = `${changeMarkerType} ${styles.marker}`
