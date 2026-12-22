import VerticalSplitOutlinedIcon from '../../ui/icons/VerticalSplitOutlined'
import WrapTextRoundedIcon from '../../ui/icons/WrapTextRounded'
import ViewStreamOutlinedIcon from '../../ui/icons/ViewStreamOutlined'
import KeyboardArrowLeftRoundedIcon from '../../ui/icons/KeyboardArrowLeftRounded'
import KeyboardArrowRightRoundedIcon from '../../ui/icons/KeyboardArrowRightRounded'
import ViewSidebarOutlinedIcon from '../../ui/icons/ViewSidebarOutlined'
import TocRoundedIcon from '../../ui/icons/TocRounded'
import CloseFullscreenRoundedIcon from '../../ui/icons/CloseFullscreenRounded'
import OpenInFullRoundedIcon from '../../ui/icons/OpenInFullRounded'
import MoreHorizIcon from '../../ui/icons/MoreHoriz'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Toggle, ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import styles from './DiffViewer.module.css'
import toolbar from './FileToolbar.module.css'
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '../../ui/Menu'
import { Tooltip } from '../../ui/Tooltip'
import { Body, ItemTitle, Meta } from '../../ui/Text'
import { splitPath } from './diffFileOrder'
import { LineCounts } from './diffShared'
import { PathTooltip } from './PathTooltip'
import { isDiffOmitted } from './omittedDiff'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { useDiffSession } from './DiffSession'

/** What the button that switches a diff between its rendered and source forms says. */
const PREVIEW_LABELS = {
  html: { preview: 'review.fullFile.html', showPreview: 'review.fullFile.renderHtml', showSource: 'review.fullFile.showHtmlSource' },
  markdown: { preview: 'review.diff.markdown.preview', showPreview: 'review.diff.markdown.showPreview', showSource: 'review.diff.markdown.showSource' },
  svg: { preview: 'review.fullFile.image', showPreview: 'review.fullFile.renderImage', showSource: 'review.fullFile.showImageSource' },
} as const

/**
 * A path on one line. Its folders give way first and its file name last, so a long path keeps the name in view.
 * Two parts rather than a right-to-left line: such a line's text stays where it was when the width changes.
 */
function HeadingPath({ path }: { path: string }) {
  const { directory, name } = splitPath(path)
  return <bdi className={styles.headingPath} dir="ltr">
    {directory ? <Body as="span" className={styles.headingFolder} mono tone="muted" truncate>{directory}/</Body> : null}
    <ItemTitle as="span" className={styles.headingName} mono size="sm" truncate>{name}</ItemTitle>
  </bdi>
}

export function FileToolbar() {
  const {
    allowFileView, blameOpen, canBlame, diffs, displayedIndex: index, layout, selectedDiff, comparedDiff, lineCounts: counts,
    previewSwitch, maximized, previewed, toggleDiffPreview, changeFileView, changeLayout, selectRelative, setViewPrefs,
    toggleMaximized, toggleOutline, toggleReviewed, toggleTree, toggleWhitespace, toggleWrapLines,
    outlineAvailable, outlineButtonRef, outlinePopoverOpen, outlineHidden, setOutlineOpened, displayedPath: path,
    reviewState, parsed, treeButtonRef, treePopoverOpen, treeHidden, setTreeOpened, view,
    whitespaceIgnored, wrapLines, features,
  } = useDiffSession()
  const count = diffs.length
  const lineCounts = selectedDiff && (comparedDiff || !isDiffOmitted(selectedDiff)) ? counts : null
  const reviewed = reviewState.enabled && selectedDiff && !isDiffOmitted(selectedDiff) && parsed.status === 'valid' ? reviewState.isReviewed(path ?? '') : null
  const previewToggle = previewSwitch && PREVIEW_LABELS[previewSwitch]
  // Rendered pages and images have no lines to lay out side by side or whose whitespace to hide.
  const lineOptions = view === 'diff' && features.layout
  const toggleBlame = () => setViewPrefs({ blame: !blameOpen })
  const t = useT()
  return (
    <Row className={toolbar.header}>
      <IconButton className={styles.treeDock} label={treeHidden ? t('review.fileTree.show') : t('review.fileTree.hide')} pressed={!treeHidden} onClick={toggleTree} tooltip><ViewSidebarOutlinedIcon /></IconButton>
      <IconButton className={styles.treeOverlay} aria-expanded={treePopoverOpen} aria-haspopup="dialog" label={t('review.fileTree.show')} onClick={() => setTreeOpened(true)} ref={treeButtonRef} tooltip><ViewSidebarOutlinedIcon /></IconButton>
      <span className={toolbar.navigation}><Tooltip content={t('review.diff.previousFileTooltip')}><span><IconButton aria-keyshortcuts="[" label={t('review.diff.previousFile')} disabled={index <= 0} onClick={() => selectRelative(-1)}><KeyboardArrowLeftRoundedIcon /></IconButton></span></Tooltip>
      <Tooltip content={t('review.diff.nextFileTooltip')}><span><IconButton aria-keyshortcuts="]" label={t('review.diff.nextFile')} disabled={index < 0 || index >= count - 1} onClick={() => selectRelative(1)}><KeyboardArrowRightRoundedIcon /></IconButton></span></Tooltip></span>
      <PathTooltip align="start" path={path} side="bottom"><Row className={toolbar.heading} gap={4}>
        <HeadingPath path={path ?? t('review.diff.selectFile')} />
        {count > 1 ? <Meta className={toolbar.count}>{index + 1}/{count}</Meta> : null}
        {/* Nothing to count until a diff GitLab left out has been compared here. */}
        {lineCounts && view === 'diff' ? <span className={toolbar.lineCounts}><LineCounts {...lineCounts} label={t('review.diff.lineCounts', { added: lineCounts.added, removed: lineCounts.removed })} /></span> : null}
      </Row></PathTooltip>
      {reviewed !== null ? <span className={toolbar.reviewed}><Tooltip describes content={t('review.diff.markReviewedHint')}><Button variant="outline" onClick={toggleReviewed} pressed={reviewed}>{reviewed ? t('review.fileTree.reviewed') : t('review.diff.markReviewed')}</Button></Tooltip></span> : null}
      <span className={lineOptions ? toolbar.whitespace : toolbar.hidden}><Tooltip describes content={whitespaceIgnored ? t('review.diff.whitespace.ignoredHint') : t('review.diff.whitespace.hint')}><Toggle onPressedChange={toggleWhitespace} pressed={whitespaceIgnored}>{t('review.diff.whitespace.toggle')}</Toggle></Tooltip></span>
      {/* The rendered Markdown preview has no code rows to wrap. */}
      <span className={features.wrap ? toolbar.wrap : toolbar.hidden}><Tooltip describes content={wrapLines ? t('review.diff.wrap.onHint') : t('review.diff.wrap.offHint')}><Toggle label={t('review.diff.wrap.toggle')} onPressedChange={toggleWrapLines} pressed={wrapLines}><WrapTextRoundedIcon /></Toggle></Tooltip></span>
      {/* The whole file has one column, so the layout cannot be changed there. */}
      <span className={lineOptions ? toolbar.layout : toolbar.hidden}><ToggleGroup required disabled={!lineOptions} label={t('review.diff.layout')} onValueChange={changeLayout} value={layout}>
        <ToggleGroupItem label={t('review.diff.unified')} tooltip={view === 'diff' ? t('review.diff.unifiedTooltip') : ''} value="unified"><ViewStreamOutlinedIcon /></ToggleGroupItem>
        <ToggleGroupItem label={t('review.diff.split')} tooltip={view === 'diff' ? t('review.diff.splitTooltip') : ''} value="split"><VerticalSplitOutlinedIcon /></ToggleGroupItem>
      </ToggleGroup></span>
      {features.blame && canBlame ? <span className={toolbar.blame}><Button variant="outline" pressed={blameOpen} onClick={toggleBlame}>{t('review.diff.blame')}</Button></span> : null}
      {previewToggle ? <span className={toolbar.markdown}><Button aria-label={t(previewed ? previewToggle.showSource : previewToggle.showPreview)} onClick={toggleDiffPreview} variant="outline">{t(previewed ? 'review.diff.markdown.source' : previewToggle.preview)}</Button></span> : null}
      {allowFileView ? <span className={toolbar.fileView}><ToggleGroup required size="sm" label={t('review.diff.viewToggle')} onValueChange={changeFileView} value={view}>
        <ToggleGroupItem value="diff">{t('review.diff.view.diff')}</ToggleGroupItem>
        <ToggleGroupItem value="file">{t('review.diff.view.file')}</ToggleGroupItem>
      </ToggleGroup></span> : null}
      <Menu>
        <MenuTrigger><IconButton className={toolbar.more} label={`${t('review.diff.view.diff')} · ${t('mergeRequest.menu.more')}`} tooltip><MoreHorizIcon /></IconButton></MenuTrigger>
        <MenuPopup align="end">
          <MenuItem disabled={index <= 0} onClick={() => selectRelative(-1)}>{t('review.diff.previousFile')}</MenuItem>
          <MenuItem disabled={index < 0 || index >= count - 1} onClick={() => selectRelative(1)}>{t('review.diff.nextFile')}</MenuItem>
          {reviewed !== null ? <MenuItem selected={reviewed} onClick={toggleReviewed}>{reviewed ? t('review.fileTree.reviewed') : t('review.diff.markReviewed')}</MenuItem> : null}
          {lineOptions ? <>
            <MenuItem selected={whitespaceIgnored} onClick={toggleWhitespace}>{t('review.diff.whitespace.toggle')}</MenuItem>
            <MenuItem selected={layout === 'unified'} onClick={() => changeLayout('unified')}>{t('review.diff.unified')}</MenuItem>
            <MenuItem selected={layout === 'split'} onClick={() => changeLayout('split')}>{t('review.diff.split')}</MenuItem>
          </> : null}
          {features.wrap ? <MenuItem selected={wrapLines} onClick={toggleWrapLines}>{t('review.diff.wrap.toggle')}</MenuItem> : null}
          {features.blame && canBlame ? <MenuItem selected={blameOpen} onClick={toggleBlame}>{t('review.diff.blame')}</MenuItem> : null}
          {previewToggle ? <MenuItem onClick={toggleDiffPreview}>{t(previewed ? previewToggle.showSource : previewToggle.showPreview)}</MenuItem> : null}
          {allowFileView ? <>
            <MenuItem selected={view === 'diff'} onClick={() => changeFileView('diff')}>{t('review.diff.view.diff')}</MenuItem>
            <MenuItem selected={view === 'file'} onClick={() => changeFileView('file')}>{t('review.diff.view.file')}</MenuItem>
          </> : null}
        </MenuPopup>
      </Menu>
      <IconButton aria-keyshortcuts={maximized ? 'Escape' : undefined} label={maximized ? t('review.diff.restore') : t('review.diff.maximize')} pressed={maximized} onClick={toggleMaximized} tooltip>{maximized ? <CloseFullscreenRoundedIcon /> : <OpenInFullRoundedIcon />}</IconButton>
      <span className={outlineAvailable ? styles.outlineSlot : `${styles.outlineSlot} ${styles.hiddenInPlace}`}>
        <IconButton className={styles.outlineDock} label={outlineHidden ? t('review.diff.outline.show') : t('review.diff.outline.hide')} pressed={!outlineHidden} onClick={toggleOutline} tooltip><TocRoundedIcon /></IconButton>
        <IconButton className={styles.outlineOverlay} aria-expanded={outlinePopoverOpen} aria-haspopup="dialog" label={t('review.diff.outline.show')} onClick={() => setOutlineOpened(true)} ref={outlineButtonRef} tooltip><TocRoundedIcon /></IconButton>
      </span>
    </Row>
  )
}
