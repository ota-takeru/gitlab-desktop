import { cssVars } from '../../ui/cssVars'
import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import OpenInFullRoundedIcon from '../../ui/icons/OpenInFullRounded'
import { Button } from '../../ui/Button'
import { Tag } from '../../ui/Tag'
import { FloatingIconButton, IconButton } from '../../ui/IconButton'
import { Tooltip } from '../../ui/Tooltip'
import { useLayoutEffect, useRef, useState } from 'react'
import { useDismiss } from '../../app/commands/useCommands'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { MarkdownBody } from '../../components/MarkdownBody'
import { projectUrlOf } from '../../lib/markdownLinks'
import { MergeRequestStateGlyph } from '../../components/MergeRequestStateIcon'
import { RelativeTime } from '../../components/RelativeTime'
import { useT } from '../../i18n/useT'
import { formatMergeRequestState, mergeRequestStateTone } from '../../lib/format'
import type { MergeRequest } from '../../types/gitlab'
import { formatNames } from './mergeActions'
import { Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import styles from './MergeRequestPreview.module.css'
import { Meta, SectionHeading } from '../../ui/Text'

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
  useDismiss(onClose)
  const people = [
    mergeRequest.assignees?.length ? t('mergeRequest.people.assigneesList', { names: formatNames(mergeRequest.assignees.map((person) => person.name)) }) : null,
    mergeRequest.reviewers?.length ? t('mergeRequest.people.reviewersList', { names: formatNames(mergeRequest.reviewers.map((person) => person.name)) }) : null,
  ].filter(Boolean)

  return (
    <Surface renderAs="aside" divider="left" positioned aria-label={t('mergeRequest.preview.label', { iid: mergeRequest.iid })} className={styles.preview} ref={rootRef}>
      {/* Keyboard and screen reader users close with Esc or the header's button; this one only saves pointer travel. */}
      {closeSpot ? <div className={styles.closeSpot} style={cssVars({ '--close-left': `${closeSpot.left}px`, '--close-top': `${closeSpot.top}px` })}><FloatingIconButton aria-hidden label={t('mergeRequest.preview.close')} onClick={onClose} tabIndex={-1} tooltip={t('mergeRequest.common.closeEsc')}><CloseRoundedIcon /></FloatingIconButton></div> : null}
      <Surface renderAs={Row} divider="bottom" className={styles.header} ref={headerRef} gap={4}>
        <Tooltip content={`${mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })} !${mergeRequest.iid}`}><Meta className={styles.reference} truncate>{mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })} !{mergeRequest.iid}</Meta></Tooltip>
        <Button onClick={onOpen} variant="solid" icon={<OpenInFullRoundedIcon />}>{t('mergeRequest.preview.open')}</Button>
        <IconButton label={t('mergeRequest.preview.close')} onClick={onClose} tooltip={t('mergeRequest.common.closeEsc')}><CloseRoundedIcon /></IconButton>
      </Surface>
      <div className={styles.body}>
        <SectionHeading wrap="anywhere">{mergeRequest.title}</SectionHeading>
        <Row className={styles.meta}>
          <Tag icon={<MergeRequestStateGlyph state={mergeRequest.state} />} tone={mergeRequestStateTone(mergeRequest.state)}>{formatMergeRequestState(mergeRequest.state, t)}</Tag>
          {approval ? <Meta>{approval}</Meta> : null}
          <Meta tone="inherit" weight="medium">{mergeRequest.author.name}</Meta>
          <RelativeTime prefix={t('mergeRequest.common.updated')} value={mergeRequest.updatedAt} />
        </Row>
        <Meta as="div" className={styles.branches} mono wrap="anywhere">{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</Meta>
        {people.length ? <Meta as="div">{people.join(' · ')}</Meta> : null}
        {mergeRequest.labels?.length ? <Row className={styles.labels}>{mergeRequest.labels.map((label) => <Tag key={label}>{label}</Tag>)}</Row> : null}
        <Surface divider="top" className={styles.description}>
          <MarkdownLinkProvider projectUrl={projectUrlOf(mergeRequest.webUrl)}><MarkdownBody body={mergeRequest.description || t('mergeRequest.common.descriptionEmpty')} /></MarkdownLinkProvider>
        </Surface>
      </div>
    </Surface>
  )
}

/** A pointer position in viewport coordinates. */
export interface PointerSpot { x: number; y: number }

/** The theme's icon button size. */
const CLOSE_SPOT_SIZE = 32
