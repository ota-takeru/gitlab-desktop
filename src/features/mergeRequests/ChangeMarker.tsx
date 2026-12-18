import { changeMarkerType } from '../../ui/changeMarkerType'
import styles from './ChangeMarker.module.css'

export type ChangeMarkerKind = 'add' | 'remove'

/** A compact UI badge for changed lines, styled apart from rendered Markdown so it is not read as document text. */
export function ChangeMarker({ firstLine, kind, lastLine, title }: { firstLine: number; kind: ChangeMarkerKind; lastLine: number; title: string }) {
  const range = firstLine === lastLine ? `L${firstLine}` : `L${firstLine}–${lastLine}`
  return <span aria-hidden className={`${markerClass} ${styles[kind]}`} title={title}><span>{kind === 'remove' ? '−' : '+'}</span><span>{range}</span></span>
}

const markerClass = `${changeMarkerType} ${styles.marker}`
