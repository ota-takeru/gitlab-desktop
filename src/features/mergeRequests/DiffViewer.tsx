import KeyboardArrowDownRoundedIcon from '../../ui/icons/KeyboardArrowDownRounded'
import KeyboardArrowUpRoundedIcon from '../../ui/icons/KeyboardArrowUpRounded'
import { IconButton } from '../../ui/IconButton'
import { Popover, PopoverPopup } from '../../ui/Popover'
import { Input } from '../../ui/Input'
import styles from './DiffViewer.module.css'
import { Tooltip } from '../../ui/Tooltip'
import { GroupLabel, Meta } from '../../ui/Text'
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Surface } from '../../ui/Surface'
import { DiffOutlineList } from './DiffOutlineList'
import { LineCounts } from './diffShared'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { Split } from '../../ui/Split'
import { DiffFile } from './DiffFile'
import { FileToolbar } from './FileToolbar'
import { FileNavigator, FileSearch } from './FileNavigator'
import { DEFAULT_TREE_WIDTH, MAX_TREE_WIDTH, MIN_TREE_WIDTH, DiffSession, useSessionState, useDiffSession, type DiffViewerProps } from './DiffSession'

export const DiffViewer = memo(function DiffWorkspace(props: DiffViewerProps) {
  const session = useSessionState(props)
  const { maximized, summaryPinned, summaryEnd, summaryLead, reviewState, reviewedCount, diffs, lineTotals, layout, view, treeHidden,
    treePopoverOpen, treeWidth, commitTreeWidth, setTreeOpened, treeButtonRef, fileTopRef, bodyRef, displayedPath,
    outlineAvailable, outlineHidden, outlinePopoverOpen, setOutlineOpened, outlineButtonRef, locateOutlineEntry,
    outline, selectOutlineEntry } = session
  const t = useT()
  const summaryCounts = <>
    <Meta>{t('review.diff.summary.files', { count: diffs.length })}</Meta>
    {reviewState.enabled && <Meta>{t('review.fileTree.reviewedCount', { reviewed: reviewedCount, total: diffs.length })}</Meta>}
    <LineCounts added={lineTotals.added} label={t('review.diff.lineCounts', { added: lineTotals.added, removed: lineTotals.removed })} removed={lineTotals.removed} />
    {lineTotals.uncounted ? <Meta>{t('review.diff.summary.uncounted', { count: lineTotals.uncounted })}</Meta> : null}
  </>
  const navigator = <FileNavigator />
  const contents = <DiffOutlineList scroller={bodyRef} locate={locateOutlineEntry} onSelect={selectOutlineEntry} outline={outline} />
  return (
    <DiffSession.Provider value={session}>
    <div className={styles.viewer} data-diff-maximized={maximized || undefined} data-diff-viewer data-layout={view === 'diff' ? layout : 'unified'}>
      {diffs.length ? summaryPinned
        ? <Row className={styles.summary} gap={8}>
          {summaryLead}
          <Row className={styles.noShrink} gap={8}>{summaryCounts}</Row>
          <div className={styles.fill} />
          {summaryEnd}
        </Row>
        : <Row className={styles.summaryWrapped} gap={8}>{summaryCounts}</Row> : null}
      <Split joined responsive="custom" className={styles.panels} start={{
        className: treeHidden || treePopoverOpen ? styles.hidden : styles.navigator,
        defaultWidth: DEFAULT_TREE_WIDTH, hint: t('review.fileTree.resizeHint'), label: t('review.fileTree.resize'),
        max: MAX_TREE_WIDTH, min: MIN_TREE_WIDTH, onWidthChange: commitTreeWidth, width: treeWidth,
        content: !treeHidden && !treePopoverOpen && <Surface renderAs="nav" divider="right" aria-label={t('review.fileTree.title')} className={styles.tree}>{navigator}</Surface>,
      }}>
        <div className={styles.readingPane}>
          <div className={styles.file} ref={fileTopRef}>
            <FileToolbar />
            <SearchBar />
            <DiffFile key={displayedPath} />
          </div>
          {outlineAvailable && !outlineHidden && !outlinePopoverOpen && <Surface renderAs="nav" divider="left" aria-label={t('review.diff.outline.title')} className={styles.outline}>
          <Surface renderAs={GroupLabel} divider="bottom" as="div" className={styles.outlineTitle}>{t('review.diff.outline.title')}</Surface>
            <DockedOutline>{contents}</DockedOutline>
          </Surface>}
        </div>
      </Split>
      <Popover onOpenChange={setTreeOpened} open={treePopoverOpen} returnFocus={treeButtonRef}>
        <PopoverPopup anchor={treeButtonRef} label={t('review.fileTree.title')}>
          <nav aria-label={t('review.fileTree.title')} className={styles.treePopup}>
            {treePopoverOpen ? navigator : null}
          </nav>
        </PopoverPopup>
      </Popover>
      <Popover onOpenChange={setOutlineOpened} open={outlinePopoverOpen} returnFocus={outlineButtonRef}>
        <PopoverPopup align="end" anchor={outlineButtonRef} label={t('review.diff.outline.title')}>
          <nav aria-label={t('review.diff.outline.title')} className={styles.outlinePopup}>
            {outlinePopoverOpen ? contents : null}
          </nav>
        </PopoverPopup>
      </Popover>
    </div>
    </DiffSession.Provider>
  )
})

function SearchBar() {
  const { diffSearch, setDiffSearch, setActiveSearch, searchQuery, activeSearchResultIndex, searchMatches, navigateSearch, treeHidden } = useDiffSession()
  const t = useT()
  return (
    <Surface divider="bottom" className={styles.searchBar}>
      <Tooltip describes side="bottom" align="start" content={t('review.diff.search.hint')}><Input onValueChange={(value) => { setDiffSearch(value); setActiveSearch(null) }} placeholder={t('review.diff.search.placeholder')} size="sm" value={diffSearch} aria-label={t('review.diff.search.placeholder')} trailing={<><Meta aria-live="polite" className={styles.matchCount}>{searchQuery.trim() ? `${activeSearchResultIndex >= 0 ? activeSearchResultIndex + 1 : 0}/${searchMatches.length}` : ''}</Meta><Tooltip content={t('review.diff.search.previousTooltip')}><span><IconButton label={t('review.diff.search.previous')} disabled={searchMatches.length === 0} onClick={() => navigateSearch(-1)}><KeyboardArrowUpRoundedIcon /></IconButton></span></Tooltip><Tooltip content={t('review.diff.search.nextTooltip')}><span><IconButton label={t('review.diff.search.next')} disabled={searchMatches.length === 0} onClick={() => navigateSearch(1)}><KeyboardArrowDownRoundedIcon /></IconButton></span></Tooltip></>} /></Tooltip>
      <div className={treeHidden ? styles.fill : styles.treeOverlay}><FileSearch inTree={false} /></div>
    </Surface>
  )
}

// Container queries decide placement. A hidden outline must not build hundreds of buttons.
function DockedOutline({ children }: { children: ReactNode }) {
  const marker = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(false)
  useLayoutEffect(() => {
    const dock = marker.current?.parentElement
    if (!dock) return
    const observer = new ResizeObserver(([entry]) => setShown(entry.contentRect.width > 0))
    observer.observe(dock)
    return () => observer.disconnect()
  }, [])
  return <><span hidden ref={marker} />{shown && children}</>
}
