import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import OpenInFullRoundedIcon from '../../ui/icons/OpenInFullRounded'
import { Button } from '../../ui/Button'
import { Tag } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { Tooltip } from '../../ui/Tooltip'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { MockMarkdown } from '../../components/mock/MockMarkdown'
import { projectUrlOf } from '../../lib/markdownLinks'
import { MergeRequestStateGlyph } from '../../components/MergeRequestStateIcon'
import { RelativeTime } from '../../components/RelativeTime'
import { useT } from '../../i18n/useT'
import { formatMergeRequestState, mergeRequestStateTone } from '../../lib/format'
import type { MergeRequest } from '../../types/gitlab'
import { formatNames } from './mergeActions'
import { Row } from '../../components/Row'
import { hairline } from '../../ui/lines'
import styles from './MergeRequestPreview.module.css'
import text from './text.module.css'

/**
 * The overview of a list row without opening the MR: what the list already
 * fetched, so it appears at once. Space on a row toggles it; while it is open
 * it follows the focused row, and Escape closes it.
 */
export function MergeRequestPreview({ approval, closeAt, mergeRequest, onClose, onOpen }: { approval: string | null; closeAt?: PointerSpot; mergeRequest: MergeRequest; onClose: () => void; onOpen: () => void }) {
  const t = useT()
  const rootRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const [closeSpot, setCloseSpot] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    // Opening the preview narrows the list, so the button that was clicked moves away
    // from the pointer; a close button appears where the pointer still is instead.
    const root = rootRef.current
    if (!closeAt || !root) { setCloseSpot(null); return }
    const box = root.getBoundingClientRect()
    const headerBottom = headerRef.current?.offsetHeight ?? 0
    const half = CLOSE_SPOT_SIZE / 2
    setCloseSpot({
      left: Math.min(Math.max(closeAt.x - box.left - half, 0), Math.max(box.width - CLOSE_SPOT_SIZE, 0)),
      top: Math.min(Math.max(closeAt.y - box.top - half, headerBottom), Math.max(box.height - CLOSE_SPOT_SIZE, headerBottom)),
    })
  }, [closeAt])
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])
  const people = [
    mergeRequest.assignees?.length ? t('mergeRequest.people.assigneesList', { names: formatNames(mergeRequest.assignees.map((person) => person.name)) }) : null,
    mergeRequest.reviewers?.length ? t('mergeRequest.people.reviewersList', { names: formatNames(mergeRequest.reviewers.map((person) => person.name)) }) : null,
  ].filter(Boolean)

  return (
    <aside aria-label={t('mergeRequest.preview.label', { iid: mergeRequest.iid })} className={`${hairline('left', { position: false })} ${styles.preview}`} ref={rootRef}>
      {/* Keyboard and screen reader users close with Esc or the header's button; this one only saves pointer travel. */}
      {closeSpot ? <div className={styles.closeSpot} style={{ left: closeSpot.left, top: closeSpot.top }}><IconButton aria-hidden floating label={t('mergeRequest.preview.close')} onClick={onClose} tabIndex={-1} tooltip={t('mergeRequest.common.closeEsc')}><CloseRoundedIcon /></IconButton></div> : null}
      <Row className={`${hairline('bottom')} ${styles.header}`} ref={headerRef} spacing={0.5}>
        <Tooltip content={`${mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })} !${mergeRequest.iid}`}><span className={`${text.caption} ${text.muted} ${text.truncate} ${styles.reference}`}>{mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })} !{mergeRequest.iid}</span></Tooltip>
        <Button onClick={onOpen} kind="primary" icon={<OpenInFullRoundedIcon />}>{t('mergeRequest.preview.open')}</Button>
        <IconButton label={t('mergeRequest.preview.close')} onClick={onClose} tooltip={t('mergeRequest.common.closeEsc')}><CloseRoundedIcon /></IconButton>
      </Row>
      <div className={styles.body}>
        <h2 className={`${text.h2} ${text.breakAnywhere}`}>{mergeRequest.title}</h2>
        <Row className={styles.meta}>
          <Tag icon={<MergeRequestStateGlyph state={mergeRequest.state} />} label={formatMergeRequestState(mergeRequest.state)} tone={mergeRequestStateTone(mergeRequest.state)} />
          {approval ? <span className={`${text.caption} ${text.muted}`}>{approval}</span> : null}
          <span className={`${text.caption} ${text.medium}`}>{mergeRequest.author.name}</span>
          <RelativeTime prefix={t('mergeRequest.common.updated')} value={mergeRequest.updatedAt} />
        </Row>
        <div className={`${text.caption} ${text.muted} ${text.code} ${text.breakAnywhere} ${styles.branches}`}>{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</div>
        {people.length ? <div className={`${text.caption} ${text.muted}`}>{people.join(' · ')}</div> : null}
        {mergeRequest.labels?.length ? <Row className={styles.labels}>{mergeRequest.labels.map((label) => <Tag key={label} label={label} />)}</Row> : null}
        <div className={`${hairline('top')} ${styles.description}`}>
          <MarkdownLinkProvider projectUrl={projectUrlOf(mergeRequest.webUrl)}><MockMarkdown body={mergeRequest.description || t('mergeRequest.common.descriptionEmpty')} /></MarkdownLinkProvider>
        </div>
      </div>
    </aside>
  )
}

/** A pointer position in viewport coordinates. */
export interface PointerSpot { x: number; y: number }

/** The theme's icon button size. */
const CLOSE_SPOT_SIZE = 32
