import { cssVars } from '../../ui/cssVars'
import { Scroll } from '../../ui/Scroll'
import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import EditNoteRoundedIcon from '../../ui/icons/EditNoteRounded'
import PushPinIcon from '../../ui/icons/PushPin'
import PushPinOutlinedIcon from '../../ui/icons/PushPinOutlined'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './MergeRequestTabs.module.css'
import { Tooltip } from '../../ui/Tooltip'

import { ApprovalIcon } from '../../components/ApprovalIcon'
import { StateIcon } from '../../components/StateIcon'
import { MergeRequestStateIcon } from '../../components/MergeRequestStateIcon'
import { useReorder } from '../../components/useReorder'
import { useT } from '../../i18n/useT'
import { useConnection } from '../connections/connectionContext'
import { mrRefKey, usePersonalWorkspace, type MrRef, type TabMeta } from '../shared/personalWorkspace'
import { mrPlace, useIsSelected } from '../../app/router/navigation'
import { useStableCallback } from '../shared/useStableCallback'
import { draftPrefix, listTitle } from './listTitle'
import { approvalKey, useApprovalStates, type ApprovalState } from './mergeRequestApprovals'
import { memo } from 'react'
import { Media, Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import { GroupLabel, Body, Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'

/**
 * Open and pinned MRs as tabs in the navigation, like Arc's sidebar: pinned
 * tabs stay at the top, MRs opened from anywhere are added below them.
 */
export function MergeRequestTabs({ collapsed, onOpen, selected }: { collapsed: boolean; onOpen: (ref: MrRef | null) => void; selected: MrRef | null }) {
  const t = useT()
  const { session } = useConnection()
  const workspace = usePersonalWorkspace(session)
  // The clicked tab is marked at once; the MR renders in a transition that a later click interrupts.
  const selectedKey = selected ? mrRefKey(selected) : null
  const close = (ref: MrRef) => {
    // Closing the shown MR shows its neighbour, as a browser does.
    if (mrRefKey(ref) === selectedKey) {
      const index = workspace.open.findIndex((item) => mrRefKey(item) === selectedKey)
      onOpen(workspace.open[index + 1] ?? workspace.open[index - 1] ?? null)
    }
    workspace.closeTab(ref)
  }
  // The same functions on every render, so a tab whose own props stay renders only when its mark changes.
  const openTab = useStableCallback((ref: MrRef) => onOpen(ref))
  const closeTab = useStableCallback((ref: MrRef) => close(ref))
  const togglePin = useStableCallback((ref: MrRef, pinned: boolean) => pinned ? workspace.unpinToOpen(ref) : workspace.togglePinned(ref))
  // Merged and closed MRs are done with approval, so only open ones are asked for.
  const approvalKeyOf = (ref: MrRef) => {
    const meta = workspace.tabs[mrRefKey(ref)]
    return meta?.projectPath && isOpen(meta.state) ? approvalKey({ iid: ref.iid, projectPath: meta.projectPath }) : null
  }
  const approvals = useApprovalStates(session?.id ?? null, session?.user.id ?? '', [...workspace.pinned, ...workspace.open].flatMap((ref) => approvalKeyOf(ref) ?? []))
  if (!session) return null
  const closeAll = () => {
    if (selectedKey && workspace.open.some((item) => mrRefKey(item) === selectedKey)) onOpen(null)
    workspace.closeAllTabs()
  }
  const tab = (ref: MrRef, pinned: boolean, reorder: Reorder) => <MarkedMergeRequestTab approval={approvals[approvalKeyOf(ref) ?? '']} collapsed={collapsed} key={mrRefKey(ref)} meta={workspace.tabs[mrRefKey(ref)]} mrRef={ref} onClose={pinned ? undefined : closeTab} onOpen={openTab} onTogglePin={togglePin} pinned={pinned} reorder={reorder} />
  const sectionLine = <Surface renderAs="li" divider="top" className={styles.sectionLine} role="separator" />
  return <Scroll focusGutter className={styles.scrollArea}>
    {workspace.pinned.length ? <TabSection items={workspace.pinned} label={t('mergeRequest.tabs.pinnedLabel')} onMove={workspace.moveTab} subheader={collapsed ? sectionLine : <SectionHeading>{t('mergeRequest.tabs.pinnedHeading')}</SectionHeading>}>{(reorder) => workspace.pinned.map((ref) => tab(ref, true, reorder))}</TabSection> : null}
    <TabSection items={workspace.open} label={t('mergeRequest.tabs.open')} onMove={workspace.moveTab} subheader={collapsed ? sectionLine : <SectionHeading action={workspace.open.length ? <Button onClick={closeAll}><Meta tone="inherit">{t('mergeRequest.tabs.closeAll')}</Meta></Button> : undefined}>{t('mergeRequest.tabs.open')}</SectionHeading>}>
      {(reorder) => <>
        {workspace.open.map((ref) => tab(ref, false, reorder))}
        {!collapsed && workspace.open.length === 0 ? <StatusText as="li" className={styles.empty} size="sm">{t('mergeRequest.tabs.empty')}</StatusText> : null}
      </>}
    </TabSection>
  </Scroll>
}

function isOpen(state: string) { return state === 'opened' || state === 'open' }

export type Reorder = ReturnType<typeof useReorder>

/** One section of tabs, reordered by dragging a tab or with Alt+↑/↓. */
function TabSection({ children, items, label, onMove, subheader }: { children: (reorder: Reorder) => React.ReactNode; items: MrRef[]; label: string; onMove: (ref: MrRef, toIndex: number) => void; subheader: React.ReactNode }) {
  const keys = items.map(mrRefKey)
  const reorder = useReorder({ axis: 'y', keys, onMove: (key, toIndex) => { const ref = items.find((item) => mrRefKey(item) === key); if (ref) onMove(ref, toIndex) } })
  return <NavList label={label} {...reorder.containerProps}>{subheader}{children(reorder)}</NavList>
}

function SectionHeading({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) {
  return <Row className={styles.sectionHeading} as="li">
    <GroupLabel>{children}</GroupLabel>
    {action}
  </Row>
}

/** A sidebar tab marked as the navigation marks it: a click renders again only the tabs whose mark changes. */
const MarkedMergeRequestTab = memo(function MarkedMergeRequestTab({ onClose, onOpen, onTogglePin, ...props }: Omit<Parameters<typeof MergeRequestTab>[0], 'onClose' | 'onOpen' | 'onTogglePin' | 'selected'> & { onClose?: (ref: MrRef) => void; onOpen: (ref: MrRef) => void; onTogglePin: (ref: MrRef, pinned: boolean) => void }) {
  const selected = useIsSelected(mrPlace(mrRefKey(props.mrRef)))
  return <MergeRequestTab {...props} onClose={onClose ? () => onClose(props.mrRef) : undefined} onOpen={() => onOpen(props.mrRef)} onTogglePin={() => onTogglePin(props.mrRef, props.pinned)} selected={selected} />
})

/** One sidebar tab; exported for the UI catalog. `approval` is left out for an MR that is not open. */
export function MergeRequestTab({ approval, collapsed, meta, mrRef, onClose, onOpen, onTogglePin, pinned, reorder, selected }: { approval?: ApprovalState; collapsed: boolean; meta?: TabMeta; mrRef: MrRef; onClose?: () => void; onOpen: () => void; onTogglePin: () => void; pinned: boolean; reorder: Reorder; selected: boolean }) {
  const t = useT()
  // GitLab reads Draft from the title, so the remembered title tells it. As in the MR list, an icon stands for the prefix.
  const draft = Boolean(meta && draftPrefix.test(meta.title))
  const name = meta?.title ? listTitle({ draft, title: meta.title }) : `!${mrRef.iid}`
  // The last part of the project path tells similar titles apart without taking a line of its own.
  const project = meta?.projectPath ? meta.projectPath.slice(meta.projectPath.lastIndexOf('/') + 1) : ''
  // The title comes first, as on screen, so the spoken name starts with the words a voice-control user reads.
  const fullName = `${meta?.title ? `${meta.title} ` : ''}${meta?.projectPath || t('mergeRequest.common.projectFallback', { id: mrRef.projectId })} !${mrRef.iid}`
  // Expanded, the name is the text on screen with the full project path after it.
  const shownName = [name, draft ? t('mrList.row.draft') : '', project ? `${project} !${mrRef.iid}` : ''].filter(Boolean).join(' ')
  const expandedName = meta?.projectPath && meta.projectPath !== project ? t('mergeRequest.tabs.nameWithPath', { name: shownName, path: meta.projectPath }) : shownName
  // Only an approval gets a mark; the tooltip and the description also tell "not approved" from "not known".
  const approved = typeof approval === 'object' && approval.count > 0 ? approval : null
  const approvalText = approval ? approvalLabel(approval, t) : null
  const key = mrRefKey(mrRef)
  // The whole row, with its buttons, moves while dragged.
  const { style, ...item } = reorder.itemProps(key)
  const dragging = !collapsed && reorder.draggingKey === key
  // Collapsed and expanded (and so a peek at the folded sidebar) keep one element tree, so the focused tab stays focused.
  return <li data-lifted={!collapsed && reorder.liftedKey === key || undefined} className={dragging ? `${styles.tabItem} ${styles.dragging}` : styles.tabItem} style={cssVars(collapsed ? undefined : style)}>
    <Tooltip delay={collapsed ? 'normal' : 'slow'} side="right" content={approvalText ? <>{fullName}<br />{approvalText}</> : fullName}>
      {collapsed
        ? <Pressable aria-current={selected ? 'page' : undefined} aria-description={approvalText ?? undefined} aria-label={pinned ? t('mergeRequest.tabs.pinnedName', { name: fullName }) : fullName} className={`${navItem} ${styles.collapsedTab}`} data-selected={selected ? 'true' : undefined} onClick={onOpen}>
          {/* Pinned tabs keep a pin mark, so they read apart from open ones when only the number fits. */}
          {pinned ? <PushPinIcon aria-hidden className={styles.pinMark} /> : null}
          {/* The state tells merged and open MRs apart even when only the number fits. Only one icon fits above it: an approval, which only open MRs show, stands for the open state too. */}
          {approved ? <span className={pinned ? `${styles.approval} ${styles.besidePin}` : styles.approval}><ApprovalIcon approval={approved} iconOnly /></span> : meta ? <MergeRequestStateIcon state={meta.state} /> : null}
          <span className={`${textClass('key', { weight: selected ? 'bold' : 'medium', line: 20 })} ${styles.number}`}>{mrRef.iid}</span>
        </Pressable>
        : <Pressable aria-current={selected ? 'page' : undefined} aria-description={[approvalText, t('mergeRequest.tabs.reorderHint')].filter(Boolean).join(', ')} aria-label={expandedName} className={[navItem, styles.tab, reorder.draggingKey ? styles.grabbing : ''].join(' ')} data-selected={selected ? 'true' : undefined} onClick={onOpen} {...item}>
          {/* The approval under the state takes no width from the title, and stays clear of the buttons. */}
          <div className={styles.marks}>
            <Media line="body">{meta ? <MergeRequestStateIcon state={meta.state} /> : <div className={styles.noState} />}</Media>
            {approved ? <Media line="body"><ApprovalIcon approval={approved} iconOnly /></Media> : null}
          </div>
          <div className={styles.text}>
            <Body lines={2} weight={selected ? 'bold' : 'medium'}>{name}</Body>
            {project || draft ? <Row className={onClose ? `${styles.source} ${styles.closable}` : styles.source} gap={4}>
              {draft ? <StateIcon icon={<EditNoteRoundedIcon />} label={t('mrList.row.draft')} /> : null}
              {project ? <><Meta className={styles.project} truncate>{project}</Meta><Meta className={styles.reference}>!{mrRef.iid}</Meta></> : null}
            </Row> : null}
          </div>
        </Pressable>}
    </Tooltip>
    {collapsed ? null : <Row className={selected || pinned ? `${styles.actions} ${styles.shown}` : styles.actions} data-no-reorder>
      <IconButton label={pinned ? t('mergeRequest.tabs.unpinTab', { iid: mrRef.iid }) : t('mergeRequest.tabs.pinTab', { iid: mrRef.iid })} tone={pinned ? 'primary' : undefined} onClick={onTogglePin} size="sm" tooltip={pinned ? t('mergeRequest.common.unpin') : t('mergeRequest.common.pin')}>{pinned ? <PushPinIcon className={styles.actionIcon} /> : <PushPinOutlinedIcon className={styles.actionIcon} />}</IconButton>
      {onClose ? <IconButton label={t('mergeRequest.tabs.closeTab', { iid: mrRef.iid })} onClick={onClose} size="sm" tooltip={t('mergeRequest.common.close')}><CloseRoundedIcon className={styles.actionIcon} /></IconButton> : null}
    </Row>}
  </li>
}

function approvalLabel(approval: ApprovalState, t: ReturnType<typeof useT>): string {
  if (approval === 'pending') return t('mrList.approval.pending')
  if (approval === 'unknown') return t('mrList.approval.unknown')
  if (approval.count === 0) return t('mrList.approval.none')
  return approval.byMe ? t('mrList.approval.countWithMe', { count: approval.count }) : t('mrList.approval.count', { count: approval.count })
}
