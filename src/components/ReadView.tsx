import type { ReactNode } from 'react'
import { useT } from '../i18n/useT'
import { formatFetchedAt } from '../lib/format'
import { Alert } from '../ui/Alert'
import { delayedReveal } from './paneMotion'
import { readOf, type ReadState } from './read'

type Notice = (error: Error) => ReactNode

interface ReadViewProps<T> {
  state: ReadState<T>
  loading?: ReactNode
  failed?: Notice
  warning?: Notice
  isEmpty?: (data: T) => boolean
  empty?: ReactNode
  children: (data: T) => ReactNode
}

export function ReadView<T>({ state, loading, failed, warning, isEmpty, empty, children }: ReadViewProps<T>) {
  const read = readOf(state)
  if (read.phase === 'failed') return failed ? failed(read.error) : <Alert tone="danger">{read.error.message}</Alert>
  if (read.phase !== 'ready') {
    if (loading == null) return null
    return typeof loading === 'string' ? <span className={delayedReveal}>{loading}</span> : <div className={delayedReveal}>{loading}</div>
  }
  const { refresh } = read.freshness
  return <>
    {refresh.phase === 'failed' ? warning ? warning(refresh.error) : <Alert tone="warning">{refresh.error.message}</Alert> : null}
    {isEmpty?.(read.data) ? empty : children(read.data)}
  </>
}

export function Freshness({ state, prefix = '' }: { state: ReadState<unknown>; prefix?: string }) {
  const t = useT()
  const read = readOf(state)
  if (read.phase !== 'ready' || read.previous) return null
  const { fetchedAt, stale, refresh } = read.freshness
  const saved = stale || refresh.phase === 'failed'
    ? fetchedAt ? t('mergeRequest.common.savedAt', { time: formatFetchedAt(fetchedAt, t) }) : t('mergeRequest.common.saved')
    : null
  const label = [saved, refresh.phase === 'refreshing' ? t('mergeRequest.common.refreshing') : null].filter(Boolean).join(' · ')
  return label ? prefix + label : null
}
