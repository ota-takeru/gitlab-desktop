import ts from 'typescript'

// Only these modules may use each API. Each timer or animation frame in a new
// module needs review so a wait for layout cannot masquerade as a user delay.
const allowed = new Map([
  ['src/app/router/focus.ts', ['querySelector']],
  ['src/app/commands/useOutsideClick.ts', ['closest', 'window pointer listener']],
  ['src/app/preferences/zoom.ts', ['window pointer listener']],
  ['src/app/router/navigation.ts', ['setTimeout', 'window pointer listener']],
  ['src/app/screens.tsx', ['setTimeout']],
  ['src/app/shell/sidebar.tsx', ['setTimeout']],
  ['src/app/stack/Preparation.tsx', ['requestAnimationFrame', 'setTimeout']],
  ['src/components/EmojiPicker.tsx', ['setTimeout']],
  ['src/components/GridOverlay.tsx', ['getBoundingClientRect', 'requestAnimationFrame']],
  ['src/components/LoadMore.tsx', ['IntersectionObserver']],
  ['src/components/MarkdownBody.tsx', ['closest', 'querySelector', 'querySelectorAll']],
  ['src/components/MarkdownEditor.tsx', ['ResizeObserver', 'getBoundingClientRect', 'querySelector', 'setTimeout']],
  ['src/components/useComposerBuffer.ts', ['setTimeout']],
  ['src/components/useGridRest.ts', ['ResizeObserver', 'getBoundingClientRect']],
  ['src/components/useReorder.ts', ['getBoundingClientRect', 'querySelector', 'querySelectorAll', 'requestAnimationFrame', 'setTimeout', 'window pointer listener']],
  ['src/components/WindowedList.tsx', ['IntersectionObserver', 'ResizeObserver', 'closest', 'querySelectorAll', 'setTimeout']],
  ['src/features/connections/ConnectionProvider.tsx', ['setTimeout']],
  ['src/features/mergeRequests/CodeGrid.tsx', ['ResizeObserver', 'getBoundingClientRect', 'querySelector']],
  ['src/features/mergeRequests/CommitRangePicker.tsx', ['ResizeObserver', 'closest', 'getBoundingClientRect', 'requestAnimationFrame']],
  ['src/features/mergeRequests/descriptionView.ts', ['IntersectionObserver']], // Whether the description is on screen.
  ['src/features/mergeRequests/DiffFile.tsx', ['window pointer listener']],
  ['src/features/mergeRequests/DiffOutlineList.tsx', ['requestAnimationFrame']],
  ['src/features/mergeRequests/DiffOverviewRuler.tsx', ['getBoundingClientRect', 'requestAnimationFrame']],
  ['src/features/mergeRequests/DiffViewer.tsx', ['ResizeObserver']],
  ['src/features/mergeRequests/toolbarFolds.ts', ['ResizeObserver']],
  ['src/features/mergeRequests/DiffSession.ts', ['getBoundingClientRect', 'setTimeout']],
  ['src/features/mergeRequests/diffTokenStore.ts', ['setTimeout']],
  ['src/features/mergeRequests/DiscussionList.tsx', ['ResizeObserver', 'requestAnimationFrame', 'setTimeout']],
  ['src/features/mergeRequests/discussionScroll.ts', ['getBoundingClientRect']],
  ['src/features/mergeRequests/FullFileView.tsx', ['closest']],
  ['src/features/mergeRequests/MergeRequestDetail.tsx', ['requestAnimationFrame', 'setTimeout']],
  ['src/features/mergeRequests/MergeRequestList.tsx', ['setTimeout']],
  ['src/features/mergeRequests/MergeRequestPreview.tsx', ['getBoundingClientRect']],
  ['src/features/mergeRequests/NotificationPanel.tsx', ['closest', 'getBoundingClientRect']],
  ['src/features/mergeRequests/omittedDiff.ts', ['setTimeout']],
  // A comment counts as read once it has been on screen for a moment.
  ['src/features/mergeRequests/ReadShownNotifications.tsx', ['setTimeout']],
  ['src/features/mergeRequests/ThreadOutline.tsx', ['IntersectionObserver']],
  ['src/features/mergeRequests/useDiscussionWindow.tsx', ['setTimeout']],
  ['src/features/shared/useDebouncedValue.ts', ['setTimeout']],
  ['src/lib/eventTargets.ts', ['closest']],
  ['src/lib/gitlab.ts', ['setTimeout']], // Abortable backoff for native read admission.
  ['src/lib/gridAudit.ts', ['closest', 'getBoundingClientRect', 'querySelectorAll']],
  ['src/lib/highlightOffThread.ts', ['setTimeout']],
  // Times operations and never acts on them: the pause between saves, and the frame that shows the content.
  ['src/lib/timings/recorder.ts', ['requestAnimationFrame', 'setTimeout', 'window pointer listener']],
  ['src/ui/Breadcrumbs.tsx', ['querySelector']],
  ['src/ui/InputFrame.tsx', ['querySelector']],
  ['src/ui/Menu.tsx', ['requestAnimationFrame']],
  ['src/ui/scrollController.ts', ['ResizeObserver', 'closest', 'getBoundingClientRect', 'querySelector', 'requestAnimationFrame']],
  ['src/ui/scrolling.ts', ['getBoundingClientRect']],
  ['src/ui/Tabs.tsx', ['querySelector']],
  ['src/ui/PathTooltip.tsx', ['closest']],
])

// MUI's names for props that hand styles, or parts of the inside, to the caller. A component here takes only a
// `className` for layout (docs/ui-design.md, "Where a component lives").
const muiProps = new Set(['sx', 'slots', 'slotProps', 'anchorEl', 'component'])

const restricted = new Set(['getBoundingClientRect', 'ResizeObserver', 'IntersectionObserver', 'querySelector', 'querySelectorAll', 'closest', 'requestAnimationFrame', 'setTimeout'])

function unwrap(node) {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) node = node.expression
  return node
}

function member(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) return node.argumentExpression.text
  if (ts.isIdentifier(node)) return node.text
}

function restrictedCall(node) {
  const callee = unwrap(node.expression)
  const api = member(callee)
  if (!restricted.has(api) && api !== 'addEventListener') return
  const receiver = callee.expression && unwrap(callee.expression)
  if (api === 'addEventListener') {
    const event = node.arguments?.[0]
    if (receiver && !['window', 'globalThis'].includes(member(receiver))) return
    if (event && ts.isStringLiteralLike(event) && /^(mouse|pointer|click|dblclick|contextmenu|auxclick|wheel)/u.test(event.text)) return 'window pointer listener'
    return
  }
  if (api === 'closest' && receiver && ts.isPropertyAccessExpression(receiver) && receiver.name.text === 'target') return
  return api
}

export function domViolations(source, file) {
  if (!/\bstyle\s*=|\b(?:sx|slots|slotProps|anchorEl|component)\b|getBoundingClientRect|ResizeObserver|IntersectionObserver|querySelector|closest|requestAnimationFrame|setTimeout|addEventListener/u.test(source)) return []
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  const violations = []
  function visit(node) {
    if (!file.startsWith('src/ui/') && ts.isJsxAttribute(node) && node.name.getText(tree) === 'style') {
      const value = node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression
      if (!value || !ts.isCallExpression(value) || !ts.isIdentifier(value.expression) || !['cssVars', 'columnStyle'].includes(value.expression.text)) {
        const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
        violations.push(`${file}:${line + 1}: pass only CSS variables through cssVars or columnStyle`)
      }
    }
    // Used on an element anywhere, or declared by a component of src/ui.
    if ((ts.isJsxAttribute(node) || (file.startsWith('src/ui/') && ts.isPropertySignature(node))) && muiProps.has(node.name.getText(tree))) {
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
      violations.push(`${file}:${line + 1}: no ${node.name.getText(tree)} prop; it is MUI's way to style or fill a component from outside`)
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const api = restrictedCall(node)
      if (api && !allowed.get(file)?.includes(api)) {
        const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
        violations.push(`${file}:${line + 1}: ${api} is restricted to named modules`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return violations
}
