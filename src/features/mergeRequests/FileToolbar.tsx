import { Fragment, type ReactNode } from 'react'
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
import SearchRoundedIcon from '../../ui/icons/SearchRounded'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Toggle, ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import styles from './DiffViewer.module.css'
import toolbar from './FileToolbar.module.css'
import { Menu, MenuCheckboxItem, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from '../../ui/Menu'
import { type ToolbarControl, useFoldedControls } from './toolbarFolds'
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
    localSource, previewSwitch, maximized, previewed, toggleDiffPreview, changeFileView, changeLayout, selectRelative, setViewPrefs,
    toggleMaximized, toggleOutline, toggleReviewed, toggleTree, toggleWhitespace, toggleWrapLines,
    outlineAvailable, outlineButtonRef, outlinePopoverOpen, outlineHidden, setOutlineOpened, displayedPath: path,
    reviewState, parsed, treeButtonRef, treePopoverOpen, treeHidden, setTreeOpened, view,
    whitespaceIgnored, wrapLines, features, findOpen, openFind, closeFind,
  } = useDiffSession()
  const count = diffs.length
  const lineCounts = selectedDiff && (comparedDiff || !isDiffOmitted(selectedDiff)) ? counts : null
  const reviewed = reviewState.enabled && selectedDiff && !isDiffOmitted(selectedDiff) && parsed.status === 'valid' ? reviewState.isReviewed(path ?? '') : null
  const previewToggle = previewSwitch && PREVIEW_LABELS[previewSwitch]
  // Rendered pages and images have no lines to lay out side by side or whose whitespace to hide.
  const lineOptions = view === 'diff' && features.layout
  const toggleBlame = () => setViewPrefs({ blame: !blameOpen })
  const t = useT()
  const [headerRef, isFolded] = useFoldedControls()
  // A folded control stays mounted, so that a tooltip or the focus does not depend on the width.
  const place = (control: ToolbarControl, available = true) => available && !isFolded(control) ? toolbar.control : toolbar.hidden
  const inMenu = (control: ToolbarControl, available: boolean, items: () => ReactNode) => available && isFolded(control) ? items() : null
  // The whole file has no diff rows to lay out or compare. Its menu keeps those items, disabled, so that the open menu
  // does not shrink and move when the reader switches between the diff and the whole file in it.
  const lineItems = lineOptions || view === 'file'
  // Only what the row has no room for, in groups of one kind each.
  const menuGroups: { key: string; items: ReactNode[] }[] = [
    { key: 'files', items: [inMenu('navigation', count > 1, () => <Fragment key="navigation">
      <MenuItem disabled={index <= 0} onClick={() => selectRelative(-1)} shortcut="[">{t('review.diff.previousFile')}</MenuItem>
      <MenuItem disabled={index < 0 || index >= count - 1} onClick={() => selectRelative(1)} shortcut="]">{t('review.diff.nextFile')}</MenuItem>
    </Fragment>)] },
    // Marking a file opens the next one, so the menu closes rather than show that file's unchecked item.
    { key: 'reviewed', items: [inMenu('reviewed', reviewed !== null, () => <MenuCheckboxItem key="reviewed" checked={reviewed === true} closeOnClick onCheckedChange={toggleReviewed}>{t('review.fileTree.reviewed')}</MenuCheckboxItem>)] },
    { key: 'view', items: [inMenu('fileView', allowFileView, () => <MenuRadioGroup key="view" label={t('review.diff.view.group')} onValueChange={changeFileView} value={view}>
      <MenuRadioItem value="diff">{t('review.diff.view.diff')}</MenuRadioItem>
      <MenuRadioItem value="file">{t('review.diff.view.file')}</MenuRadioItem>
    </MenuRadioGroup>)] },
    { key: 'layout', items: [inMenu('layout', lineItems, () => <MenuRadioGroup key="layout" disabled={!lineOptions} label={t('review.diff.layout')} onValueChange={changeLayout} value={layout}>
      <MenuRadioItem value="unified">{t('review.diff.unified')}</MenuRadioItem>
      <MenuRadioItem value="split">{t('review.diff.split')}</MenuRadioItem>
    </MenuRadioGroup>)] },
    { key: 'options', items: [
      inMenu('preview', Boolean(previewToggle), () => previewToggle ? <MenuCheckboxItem key="preview" checked={previewed} onCheckedChange={toggleDiffPreview}>{t(previewToggle.preview)}</MenuCheckboxItem> : null),
      inMenu('wrap', features.wrap, () => <MenuCheckboxItem key="wrap" checked={wrapLines} onCheckedChange={toggleWrapLines}>{t('review.diff.wrap.toggle')}</MenuCheckboxItem>),
      inMenu('whitespace', lineItems, () => <MenuCheckboxItem key="whitespace" checked={whitespaceIgnored} disabled={!lineOptions} onCheckedChange={toggleWhitespace}>{t('review.diff.whitespace.toggle')}</MenuCheckboxItem>),
      inMenu('blame', features.blame && canBlame, () => <MenuCheckboxItem key="blame" checked={blameOpen} onCheckedChange={toggleBlame}>{t('review.diff.blame')}</MenuCheckboxItem>),
    ] },
  ].map((group) => ({ ...group, items: group.items.filter(Boolean) })).filter((group) => group.items.length > 0)
  return (
    <Row className={toolbar.header} ref={headerRef}>
      <IconButton className={styles.treeDock} label={treeHidden ? t('review.fileTree.show') : t('review.fileTree.hide')} pressed={!treeHidden} onClick={toggleTree} tooltip><ViewSidebarOutlinedIcon /></IconButton>
      <IconButton className={styles.treeOverlay} aria-expanded={treePopoverOpen} aria-haspopup="dialog" label={t('review.fileTree.show')} onClick={() => setTreeOpened(true)} ref={treeButtonRef} tooltip><ViewSidebarOutlinedIcon /></IconButton>
      <span className={place('navigation')}><Tooltip content={t('review.diff.previousFileTooltip')}><span><IconButton aria-keyshortcuts="[" label={t('review.diff.previousFile')} disabled={index <= 0} onClick={() => selectRelative(-1)}><KeyboardArrowLeftRoundedIcon /></IconButton></span></Tooltip>
      <Tooltip content={t('review.diff.nextFileTooltip')}><span><IconButton aria-keyshortcuts="]" label={t('review.diff.nextFile')} disabled={index < 0 || index >= count - 1} onClick={() => selectRelative(1)}><KeyboardArrowRightRoundedIcon /></IconButton></span></Tooltip></span>
      <PathTooltip align="start" path={path} side="bottom"><Row className={toolbar.heading} gap={4}>
        <HeadingPath path={path ?? t('review.diff.selectFile')} />
        {count > 1 ? <Meta className={toolbar.count}>{index + 1}/{count}</Meta> : null}
        {/* Nothing to count until a diff GitLab left out has been compared here. */}
        {lineCounts && view === 'diff' ? <span className={toolbar.lineCounts}><LineCounts {...lineCounts} label={t('review.diff.lineCounts', { added: lineCounts.added, removed: lineCounts.removed })} /></span> : null}
      </Row></PathTooltip>
      {reviewed !== null ? <span className={place('reviewed')}><Tooltip describes content={t(localSource ? 'review.local.markReviewedHint' : 'review.diff.markReviewedHint')}><Button variant="outline" onClick={toggleReviewed} pressed={reviewed}>{reviewed ? t('review.fileTree.reviewed') : t('review.diff.markReviewed')}</Button></Tooltip></span> : null}
      <span className={place('whitespace', lineOptions)}><Tooltip describes content={whitespaceIgnored ? t('review.diff.whitespace.ignoredHint') : t('review.diff.whitespace.hint')}><Toggle onPressedChange={toggleWhitespace} pressed={whitespaceIgnored}>{t('review.diff.whitespace.toggle')}</Toggle></Tooltip></span>
      {/* The rendered Markdown preview has no code rows to wrap. */}
      <span className={place('wrap', features.wrap)}><Tooltip describes content={wrapLines ? t('review.diff.wrap.onHint') : t('review.diff.wrap.offHint')}><Toggle label={t('review.diff.wrap.toggle')} onPressedChange={toggleWrapLines} pressed={wrapLines}><WrapTextRoundedIcon /></Toggle></Tooltip></span>
      {/* The whole file has one column, so the layout cannot be changed there. */}
      <span className={place('layout', lineOptions)}><ToggleGroup required disabled={!lineOptions} label={t('review.diff.layout')} onValueChange={changeLayout} value={layout}>
        <ToggleGroupItem label={t('review.diff.unified')} tooltip={view === 'diff' ? t('review.diff.unifiedTooltip') : ''} value="unified"><ViewStreamOutlinedIcon /></ToggleGroupItem>
        <ToggleGroupItem label={t('review.diff.split')} tooltip={view === 'diff' ? t('review.diff.splitTooltip') : ''} value="split"><VerticalSplitOutlinedIcon /></ToggleGroupItem>
      </ToggleGroup></span>
      {features.blame && canBlame ? <span className={place('blame')}><Button variant="outline" pressed={blameOpen} onClick={toggleBlame}>{t('review.diff.blame')}</Button></span> : null}
      {previewToggle ? <span className={place('preview')}><Button aria-label={t(previewed ? previewToggle.showSource : previewToggle.showPreview)} onClick={toggleDiffPreview} variant="outline">{t(previewed ? 'review.diff.markdown.source' : previewToggle.preview)}</Button></span> : null}
      {allowFileView ? <span className={place('fileView')}><ToggleGroup required size="sm" label={t('review.diff.viewToggle')} onValueChange={changeFileView} value={view}>
        <ToggleGroupItem value="diff">{t('review.diff.view.diff')}</ToggleGroupItem>
        <ToggleGroupItem value="file">{t('review.diff.view.file')}</ToggleGroupItem>
      </ToggleGroup></span> : null}
      <IconButton aria-keyshortcuts="Control+F" label={t('review.diff.search.open')} onClick={findOpen ? closeFind : openFind} pressed={findOpen} tooltip={t('review.diff.search.openTooltip')}><SearchRoundedIcon /></IconButton>
      {menuGroups.length > 0 ? <Menu>
        <MenuTrigger><IconButton label={`${t('review.diff.view.diff')} · ${t('mergeRequest.menu.more')}`} tooltip><MoreHorizIcon /></IconButton></MenuTrigger>
        <MenuPopup align="end">
          {menuGroups.map(({ key, items }, at) => <Fragment key={key}>{at > 0 ? <MenuSeparator /> : null}{items}</Fragment>)}
        </MenuPopup>
      </Menu> : null}
      <IconButton aria-keyshortcuts={maximized ? 'Escape' : undefined} label={maximized ? t('review.diff.restore') : t('review.diff.maximize')} pressed={maximized} onClick={toggleMaximized} tooltip>{maximized ? <CloseFullscreenRoundedIcon /> : <OpenInFullRoundedIcon />}</IconButton>
      <span className={outlineAvailable ? styles.outlineSlot : `${styles.outlineSlot} ${styles.hiddenInPlace}`}>
        <IconButton className={styles.outlineDock} label={outlineHidden ? t('review.diff.outline.show') : t('review.diff.outline.hide')} pressed={!outlineHidden} onClick={toggleOutline} tooltip><TocRoundedIcon /></IconButton>
        <IconButton className={styles.outlineOverlay} aria-expanded={outlinePopoverOpen} aria-haspopup="dialog" label={t('review.diff.outline.show')} onClick={() => setOutlineOpened(true)} ref={outlineButtonRef} tooltip><TocRoundedIcon /></IconButton>
      </span>
    </Row>
  )
}
