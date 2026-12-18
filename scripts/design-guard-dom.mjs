import ts from 'typescript'

// Only these modules may use each API. Each timer or animation frame in a new
// module needs review so a wait for layout cannot masquerade as a user delay.
const allowed = new Map([
  ['src/app/router/focus.ts', ['querySelector']],
  ['src/app/router/navigation.ts', ['setTimeout', 'window pointer listener']],
  ['src/app/screens.tsx', ['setTimeout']],
  ['src/app/shell/sidebar.tsx', ['setTimeout']],
  ['src/app/stack/Preparation.tsx', ['requestAnimationFrame', 'setTimeout']],
  ['src/components/EmojiPicker.tsx', ['setTimeout']],
  ['src/components/GridOverlay.tsx', ['getBoundingClientRect', 'requestAnimationFrame']],
  ['src/components/LoadMore.tsx', ['IntersectionObserver']],
  ['src/components/MarkdownBody.tsx', ['ResizeObserver', 'closest', 'getBoundingClientRect', 'querySelector']],
  ['src/components/MarkdownEditor.tsx', ['ResizeObserver', 'getBoundingClientRect', 'querySelector', 'setTimeout']],
  ['src/components/useComposerBuffer.ts', ['setTimeout']],
  ['src/components/useReorder.ts', ['getBoundingClientRect', 'querySelector', 'querySelectorAll', 'requestAnimationFrame', 'setTimeout', 'window pointer listener']],
  ['src/components/WindowedList.tsx', ['IntersectionObserver', 'ResizeObserver', 'closest', 'querySelectorAll', 'setTimeout']],
  ['src/features/connections/ConnectionProvider.tsx', ['setTimeout']],
  ['src/features/mergeRequests/CodeGrid.tsx', ['ResizeObserver', 'getBoundingClientRect', 'querySelector']],
  ['src/features/mergeRequests/CommitRangePicker.tsx', ['ResizeObserver', 'closest', 'getBoundingClientRect', 'requestAnimationFrame']],
  ['src/features/mergeRequests/DiffFile.tsx', ['querySelector', 'window pointer listener']],
  ['src/features/mergeRequests/DiffOutlineList.tsx', ['getBoundingClientRect', 'querySelector', 'requestAnimationFrame']],
  ['src/features/mergeRequests/DiffOverviewRuler.tsx', ['ResizeObserver', 'getBoundingClientRect', 'querySelector', 'querySelectorAll', 'requestAnimationFrame']],
  ['src/features/mergeRequests/DiffViewer.tsx', ['ResizeObserver']],
  ['src/features/mergeRequests/DiffSession.ts', ['closest', 'getBoundingClientRect', 'querySelector', 'querySelectorAll', 'setTimeout']],
  ['src/features/mergeRequests/diffShared.tsx', ['closest', 'getBoundingClientRect', 'querySelector', 'querySelectorAll']],
  ['src/features/mergeRequests/diffTokenStore.ts', ['setTimeout']],
  ['src/features/mergeRequests/DiscussionList.tsx', ['ResizeObserver', 'requestAnimationFrame', 'setTimeout']],
  ['src/features/mergeRequests/discussionScroll.ts', ['ResizeObserver', 'closest', 'getBoundingClientRect', 'querySelectorAll', 'requestAnimationFrame']],
  ['src/features/mergeRequests/DiscussionTab.tsx', ['querySelector']],
  ['src/features/mergeRequests/FullFileView.tsx', ['getBoundingClientRect', 'querySelectorAll']],
  ['src/features/mergeRequests/MergeRequestDetail.tsx', ['closest', 'getBoundingClientRect', 'querySelector', 'querySelectorAll', 'requestAnimationFrame', 'setTimeout']],
  ['src/features/mergeRequests/MergeRequestList.tsx', ['setTimeout']],
  ['src/features/mergeRequests/MergeRequestPreview.tsx', ['getBoundingClientRect']],
  ['src/features/mergeRequests/NotificationPanel.tsx', ['closest', 'getBoundingClientRect']],
  ['src/features/mergeRequests/omittedDiff.ts', ['setTimeout']],
  ['src/features/mergeRequests/ThreadOutline.tsx', ['IntersectionObserver', 'closest', 'getBoundingClientRect', 'querySelector', 'querySelectorAll']],
  ['src/features/mergeRequests/useDiscussionWindow.tsx', ['setTimeout']],
  ['src/features/shared/useDebouncedValue.ts', ['setTimeout']],
  ['src/lib/eventTargets.ts', ['closest']],
  ['src/lib/gridAudit.ts', ['closest', 'getBoundingClientRect', 'querySelectorAll']],
  ['src/lib/highlightOffThread.ts', ['setTimeout']],
  ['src/ui/Breadcrumbs.tsx', ['querySelector']],
  ['src/ui/ChoiceGrid.tsx', ['querySelector']],
  ['src/ui/Input.tsx', ['querySelector']],
  ['src/ui/Menu.tsx', ['requestAnimationFrame']],
  ['src/ui/scrollController.ts', ['closest', 'querySelector', 'ResizeObserver', 'getBoundingClientRect', 'requestAnimationFrame']],
  ['src/ui/scrolling.ts', ['getBoundingClientRect']],
  ['src/ui/Tabs.tsx', ['querySelector']],
  ['src/ui/TextArea.tsx', ['querySelector']],
  ['src/ui/Tooltip.tsx', ['closest']],
])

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
  if (!/getBoundingClientRect|ResizeObserver|IntersectionObserver|querySelector|closest|requestAnimationFrame|setTimeout|addEventListener/u.test(source)) return []
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  const violations = []
  function visit(node) {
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
