import VerticalSplitOutlinedIcon from '../../ui/icons/VerticalSplitOutlined'
import WrapTextRoundedIcon from '../../ui/icons/WrapTextRounded'
import ViewStreamOutlinedIcon from '../../ui/icons/ViewStreamOutlined'
import KeyboardArrowLeftRoundedIcon from '../../ui/icons/KeyboardArrowLeftRounded'
import KeyboardArrowRightRoundedIcon from '../../ui/icons/KeyboardArrowRightRounded'
import ViewSidebarOutlinedIcon from '../../ui/icons/ViewSidebarOutlined'
import TocRoundedIcon from '../../ui/icons/TocRounded'
import CloseFullscreenRoundedIcon from '../../ui/icons/CloseFullscreenRounded'
import OpenInFullRoundedIcon from '../../ui/icons/OpenInFullRounded'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Toggle, ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import styles from './DiffViewer.module.css'
import { Tooltip } from '../../ui/Tooltip'
import { Body, ItemTitle, Meta } from '../../ui/Text'
import { Surface } from '../../ui/Surface'
import { splitPath } from './diffFileOrder'
import { LineCounts } from './diffShared'
import { PathTooltip } from './PathTooltip'
import { isDiffOmitted } from './omittedDiff'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { useDiffSession } from './DiffSession'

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
    markdownDiff, diffSearch, maximized, changeFileView, changeLayout, selectRelative, setViewPrefs,
    toggleMarkdown, toggleMaximized, toggleOutline, toggleReviewed, toggleTree, toggleWhitespace, toggleWrapLines,
    outlineAvailable, outlineButtonRef, outlinePopoverOpen, outlineHidden, setOutlineOpened, displayedPath: path,
    renderedMarkdownDiff, reviewState, parsed, treeButtonRef, treePopoverOpen, treeHidden, setTreeOpened, view,
    whitespaceIgnored, wrapLines, features,
  } = useDiffSession()
  const count = diffs.length
  const lineCounts = selectedDiff && (comparedDiff || !isDiffOmitted(selectedDiff)) ? counts : null
  const reviewed = reviewState.enabled && selectedDiff && !isDiffOmitted(selectedDiff) && parsed.status === 'valid' ? reviewState.isReviewed(path ?? '') : null
  const markdownToggle = features.markdown && markdownDiff && !diffSearch.trim()
  const toggleBlame = () => setViewPrefs({ blame: !blameOpen })
  const t = useT()
  // Diff-only controls keep their place in the whole-file view, so the header does not rewrap and move the content and the view switch under the pointer.
  const diffOnlySx = view === 'diff' ? undefined : { visibility: 'hidden' } as const
  return (
    <Surface renderAs={Row} divider="bottom" positioned className={styles.fileHeader} gap={8}>
      <IconButton className={styles.treeDock} label={treeHidden ? t('review.fileTree.show') : t('review.fileTree.hide')} pressed={!treeHidden} onClick={toggleTree} tooltip><ViewSidebarOutlinedIcon /></IconButton>
      <IconButton className={styles.treeOverlay} aria-expanded={treePopoverOpen} aria-haspopup="dialog" label={t('review.fileTree.show')} onClick={() => setTreeOpened(true)} ref={treeButtonRef} tooltip><ViewSidebarOutlinedIcon /></IconButton>
      <Tooltip content={t('review.diff.previousFileTooltip')}><span><IconButton aria-keyshortcuts="[" label={t('review.diff.previousFile')} disabled={index <= 0} onClick={() => selectRelative(-1)}><KeyboardArrowLeftRoundedIcon /></IconButton></span></Tooltip>
      <Tooltip content={t('review.diff.nextFileTooltip')}><span><IconButton aria-keyshortcuts="]" label={t('review.diff.nextFile')} disabled={index < 0 || index >= count - 1} onClick={() => selectRelative(1)}><KeyboardArrowRightRoundedIcon /></IconButton></span></Tooltip>
      <PathTooltip align="start" path={path} side="bottom"><Row className={styles.headingLine} gap={8}>
        <HeadingPath path={path ?? t('review.diff.selectFile')} />
        {count > 1 ? <Meta className={styles.noShrink}>{index + 1}/{count}</Meta> : null}
        {/* Nothing to count until a diff GitLab left out has been compared here. */}
        {lineCounts ? <LineCounts {...lineCounts} label={t('review.diff.lineCounts', { added: lineCounts.added, removed: lineCounts.removed })} style={diffOnlySx} /> : null}
      </Row></PathTooltip>
      {reviewed !== null ? <Tooltip describes content={t('review.diff.markReviewedHint')}><Button kind="secondary" onClick={toggleReviewed} pressed={reviewed}>{reviewed ? t('review.fileTree.reviewed') : t('review.diff.markReviewed')}</Button></Tooltip> : null}
      <Tooltip describes content={whitespaceIgnored ? t('review.diff.whitespace.ignoredHint') : t('review.diff.whitespace.hint')}><Toggle className={view === 'diff' ? styles.noShrink : `${styles.noShrink} ${styles.hiddenInPlace}`} onPressedChange={toggleWhitespace} pressed={whitespaceIgnored}>{t('review.diff.whitespace.toggle')}</Toggle></Tooltip>
      {/* The rendered Markdown preview has no code rows to wrap. */}
      <Tooltip describes content={wrapLines ? t('review.diff.wrap.onHint') : t('review.diff.wrap.offHint')}><Toggle className={!features.wrap ? `${styles.noShrink} ${styles.hiddenInPlace}` : styles.noShrink} label={t('review.diff.wrap.toggle')} onPressedChange={toggleWrapLines} pressed={wrapLines}><WrapTextRoundedIcon fontSize="small" /></Toggle></Tooltip>
      {/* The whole file has one column, so the layout stays in view but cannot be changed there. */}
      <Tooltip content={view === 'diff' ? '' : t('review.diff.layoutFileHint')} describes><ToggleGroup className={styles.noShrink} disabled={view !== 'diff'} label={t('review.diff.layout')} onValueChange={changeLayout} value={layout}>
        <ToggleGroupItem label={t('review.diff.unified')} tooltip={view === 'diff' ? t('review.diff.unifiedTooltip') : ''} value="unified"><ViewStreamOutlinedIcon fontSize="small" /></ToggleGroupItem>
        <ToggleGroupItem label={t('review.diff.split')} tooltip={view === 'diff' ? t('review.diff.splitTooltip') : ''} value="split"><VerticalSplitOutlinedIcon fontSize="small" /></ToggleGroupItem>
      </ToggleGroup></Tooltip>
      {features.blame && canBlame ? <Button kind="secondary" pressed={blameOpen} onClick={toggleBlame}>{t('review.diff.blame')}</Button> : null}
      {markdownToggle ? <Button aria-label={renderedMarkdownDiff ? t('review.diff.markdown.showSource') : t('review.diff.markdown.showPreview')} onClick={toggleMarkdown} kind="secondary">{renderedMarkdownDiff ? t('review.diff.markdown.source') : t('review.diff.markdown.preview')}</Button> : null}
       {allowFileView ? <ToggleGroup className={styles.noShrink} label={t('review.diff.viewToggle')} onValueChange={changeFileView} value={view}>
        <ToggleGroupItem value="diff">{t('review.diff.view.diff')}</ToggleGroupItem>
        <ToggleGroupItem value="file">{t('review.diff.view.file')}</ToggleGroupItem>
      </ToggleGroup> : null}
      <IconButton aria-keyshortcuts={maximized ? 'Escape' : undefined} label={maximized ? t('review.diff.restore') : t('review.diff.maximize')} pressed={maximized} onClick={toggleMaximized} tooltip>{maximized ? <CloseFullscreenRoundedIcon /> : <OpenInFullRoundedIcon />}</IconButton>
      <span style={{ marginLeft: 'auto', visibility: outlineAvailable ? undefined : 'hidden' }}>
        <IconButton className={styles.outlineDock} label={outlineHidden ? t('review.diff.outline.show') : t('review.diff.outline.hide')} pressed={!outlineHidden} onClick={toggleOutline} tooltip><TocRoundedIcon /></IconButton>
        <IconButton className={styles.outlineOverlay} aria-expanded={outlinePopoverOpen} aria-haspopup="dialog" label={t('review.diff.outline.show')} onClick={() => setOutlineOpened(true)} ref={outlineButtonRef} tooltip><TocRoundedIcon /></IconButton>
      </span>
    </Surface>
  )
}
