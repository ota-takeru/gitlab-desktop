import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import PushPinIcon from '../../ui/icons/PushPin'
import PushPinOutlinedIcon from '../../ui/icons/PushPinOutlined'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './MergeRequestTabs.module.css'
import { Tooltip } from '../../ui/Tooltip'
import { startTransition } from 'react'

import { MergeRequestStateIcon } from '../../components/MergeRequestStateIcon'
import { useReorder } from '../../components/useReorder'
import { useT } from '../../i18n/useT'
import { useConnection } from '../connections/connectionContext'
import { mrRefKey, usePersonalWorkspace, type MrRef, type TabMeta } from '../shared/personalWorkspace'
import { Row } from '../../components/Row'
import { hairline } from '../../ui/lines'
import { firstLine } from '../../ui/rows'
import text from './text.module.css'

/**
 * Open and pinned MRs as tabs in the navigation, like Arc's sidebar: pinned
 * tabs stay at the top, MRs opened from anywhere are added below them.
 */
export function MergeRequestTabs({ collapsed, onOpen, selected }: { collapsed: boolean; onOpen: (ref: MrRef | null) => void; selected: MrRef | null }) {
  const t = useT()
  const { session } = useConnection()
  const workspace = usePersonalWorkspace(session)
  if (!session) return null
  const selectedKey = selected ? mrRefKey(selected) : null
  // The MR, and with it the selected tab, renders in a transition that a later click interrupts.
  const open = (ref: MrRef) => startTransition(() => onOpen(ref))
  const close = (ref: MrRef) => {
    // Closing the shown MR shows its neighbour, as a browser does.
    if (mrRefKey(ref) === selectedKey) {
      const index = workspace.open.findIndex((item) => mrRefKey(item) === selectedKey)
      onOpen(workspace.open[index + 1] ?? workspace.open[index - 1] ?? null)
    }
    workspace.closeTab(ref)
  }
  const closeAll = () => {
    if (selectedKey && workspace.open.some((item) => mrRefKey(item) === selectedKey)) onOpen(null)
    workspace.closeAllTabs()
  }
  const tab = (ref: MrRef, pinned: boolean, reorder: Reorder) => <MergeRequestTab collapsed={collapsed} key={mrRefKey(ref)} meta={workspace.tabs[mrRefKey(ref)]} mrRef={ref} onClose={pinned ? undefined : () => close(ref)} onOpen={() => open(ref)} onTogglePin={() => pinned ? workspace.unpinToOpen(ref) : workspace.togglePinned(ref)} pinned={pinned} reorder={reorder} selected={mrRefKey(ref) === selectedKey} />
  const sectionLine = <li className={`${hairline('top')} ${styles.sectionLine}`} role="separator" />
  return <div className={styles.scrollArea}>
    {workspace.pinned.length ? <TabSection items={workspace.pinned} label={t('mergeRequest.tabs.pinnedLabel')} onMove={workspace.moveTab} subheader={collapsed ? sectionLine : <SectionHeading>{t('mergeRequest.tabs.pinnedHeading')}</SectionHeading>}>{(reorder) => workspace.pinned.map((ref) => tab(ref, true, reorder))}</TabSection> : null}
    <TabSection items={workspace.open} label={t('mergeRequest.tabs.open')} onMove={workspace.moveTab} subheader={collapsed ? sectionLine : <SectionHeading action={workspace.open.length ? <Button onClick={closeAll}><span className={text.caption}>{t('mergeRequest.tabs.closeAll')}</span></Button> : undefined}>{t('mergeRequest.tabs.open')}</SectionHeading>}>
      {(reorder) => <>
        {workspace.open.map((ref) => tab(ref, false, reorder))}
        {!collapsed && workspace.open.length === 0 ? <li className={`${text.caption} ${text.muted} ${styles.empty}`}>{t('mergeRequest.tabs.empty')}</li> : null}
      </>}
    </TabSection>
  </div>
}

export type Reorder = ReturnType<typeof useReorder>

/** One section of tabs, reordered by dragging a tab or with Alt+↑/↓. */
function TabSection({ children, items, label, onMove, subheader }: { children: (reorder: Reorder) => React.ReactNode; items: MrRef[]; label: string; onMove: (ref: MrRef, toIndex: number) => void; subheader: React.ReactNode }) {
  const keys = items.map(mrRefKey)
  const reorder = useReorder({ axis: 'y', keys, onMove: (key, toIndex) => { const ref = items.find((item) => mrRefKey(item) === key); if (ref) onMove(ref, toIndex) } })
  return <NavList label={label} {...reorder.containerProps}>{subheader}{children(reorder)}</NavList>
}

function SectionHeading({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) {
  return <Row className={styles.sectionHeading} component="li">
    <span className={`${text.overline} ${text.muted}`}>{children}</span>
    {action}
  </Row>
}

/** One sidebar tab; exported for the UI catalog. */
export function MergeRequestTab({ collapsed, meta, mrRef, onClose, onOpen, onTogglePin, pinned, reorder, selected }: { collapsed: boolean; meta?: TabMeta; mrRef: MrRef; onClose?: () => void; onOpen: () => void; onTogglePin: () => void; pinned: boolean; reorder: Reorder; selected: boolean }) {
  const t = useT()
  const name = meta?.title || `!${mrRef.iid}`
  // The last part of the project path tells similar titles apart without taking a line of its own.
  const project = meta?.projectPath ? meta.projectPath.slice(meta.projectPath.lastIndexOf('/') + 1) : ''
  // The title comes first, as on screen, so the spoken name starts with the words a voice-control user reads.
  const fullName = `${meta?.title ? `${meta.title} ` : ''}${meta?.projectPath || t('mergeRequest.common.projectFallback', { id: mrRef.projectId })} !${mrRef.iid}`
  // Expanded, the name is the text on screen with the full project path after it.
  const shownName = project ? `${name} ${project} !${mrRef.iid}` : name
  const expandedName = meta?.projectPath && meta.projectPath !== project ? t('mergeRequest.tabs.nameWithPath', { name: shownName, path: meta.projectPath }) : shownName
  const key = mrRefKey(mrRef)
  // The whole row, with its buttons, moves while dragged.
  const { style, ...item } = reorder.itemProps(key)
  const dragging = !collapsed && reorder.draggingKey === key
  // Collapsed and expanded (and so a peek at the folded sidebar) keep one element tree, so the focused tab stays focused.
  return <li className={dragging ? `${styles.tabItem} ${styles.dragging}` : styles.tabItem} style={collapsed ? undefined : style}>
    <Tooltip delay={collapsed ? 'normal' : 'slow'} side="right" content={fullName}>
      {collapsed
        ? <Pressable aria-current={selected ? 'page' : undefined} aria-label={pinned ? t('mergeRequest.tabs.pinnedName', { name: fullName }) : fullName} className={`${navItem} ${styles.collapsedTab}`} data-selected={selected ? 'true' : undefined} onClick={onOpen}>
          {/* Pinned tabs keep a pin mark, so they read apart from open ones when only the number fits. */}
          {pinned ? <PushPinIcon aria-hidden className={styles.pinMark} /> : null}
          {/* The state tells merged and open MRs apart even when only the number fits. */}
          {meta ? <MergeRequestStateIcon state={meta.state} /> : null}
          <span className={`${styles.number}${selected ? ` ${styles.selected}` : ''}`}>{mrRef.iid}</span>
        </Pressable>
        : <Pressable aria-current={selected ? 'page' : undefined} aria-description={t('mergeRequest.tabs.reorderHint')} aria-label={expandedName} className={[navItem, styles.tab, reorder.draggingKey ? styles.grabbing : ''].join(' ')} data-selected={selected ? 'true' : undefined} onClick={onOpen} {...item}>
          <div className={firstLine('body2')}>{meta ? <MergeRequestStateIcon state={meta.state} /> : <div className={styles.noState} />}</div>
          <div className={styles.text}>
            <p className={`${text.clamp2} ${styles.name}${selected ? ` ${styles.selected}` : ''}`}>{name}</p>
            {project ? <span className={`${text.caption} ${text.muted} ${text.truncate} ${styles.project}${onClose ? ` ${styles.closable}` : ''}`}>{project} !{mrRef.iid}</span> : null}
          </div>
        </Pressable>}
    </Tooltip>
    {collapsed ? null : <Row className={selected || pinned ? `${styles.actions} ${styles.shown}` : styles.actions} data-no-reorder>
      <IconButton label={pinned ? t('mergeRequest.tabs.unpinTab', { iid: mrRef.iid }) : t('mergeRequest.tabs.pinTab', { iid: mrRef.iid })} tone={pinned ? 'primary' : undefined} onClick={onTogglePin} compact tooltip={pinned ? t('mergeRequest.common.unpin') : t('mergeRequest.common.pin')}>{pinned ? <PushPinIcon className={styles.actionIcon} fontSize="inherit" /> : <PushPinOutlinedIcon className={styles.actionIcon} fontSize="inherit" />}</IconButton>
      {onClose ? <IconButton label={t('mergeRequest.tabs.closeTab', { iid: mrRef.iid })} onClick={onClose} compact tooltip={t('mergeRequest.common.close')}><CloseRoundedIcon className={styles.actionIcon} fontSize="inherit" /></IconButton> : null}
    </Row>}
  </li>
}

/** Pin and close keep a small icon in a 24px target. */
