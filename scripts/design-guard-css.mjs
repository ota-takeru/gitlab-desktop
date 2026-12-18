import { widthThresholds } from '../src/tokens.ts'

// The design guard's rules for CSS (the CSS Modules under src): type, radii, spacing, line heights, heights,
// borders, negative side margins, icon sizes and row alignment. Raw colours are checked by design-guard.mjs
// for every file.
// A declaration is left alone when its line or the line before has the mark the rule names, with its reason:
// `grid-exempt` covers spacing and `edge-exempt` covers negative side margins. Neither allows a border.

const iconSizes = new Set([14, 16, 18, 20, 24, 32, 40])
const px = (token) => (/^-?\d+(?:\.\d+)?px$/u.test(token) ? Number.parseFloat(token) : undefined)
const isFree = (token) => token === '0' || token === 'auto' || token === 'inherit' || token.startsWith('var(')
const tokensOf = (value) => value.replace(/!important/u, '').trim().split(/\s+(?![^(]*\))/u)

/** Each innermost `selector { declarations }` block, with the index where its declarations start. */
function blocks(code) {
  const found = []
  for (const match of code.matchAll(/([^{}]*)\{([^{}]*)\}/gu)) {
    const selector = match[1].trim().split(/[;}]/u).pop().trim()
    found.push({ selector, body: match[2], start: match.index + match[0].indexOf('{') + 1 })
  }
  return found
}

/** The declarations of a block as { property, value, index }. */
function declarations(block) {
  const found = []
  for (const match of block.body.matchAll(/([a-z-]+)\s*:\s*([^;]+)/giu)) {
    found.push({ property: match[1].toLowerCase(), value: match[2].trim(), index: block.start + match.index })
  }
  return found
}

/**
 * Violations in one CSS file, as `path:line: message` strings.
 * `typography: false` skips the type rules, for development-only styles, as design-guard.mjs does for src/pages.
 * `roles: true` is for a file outside src/ui: its text takes its type from the text roles (src/ui/Text.tsx,
 * src/ui/textClass.ts), so it may not use their custom properties (`--text-*`) or set a font family.
 */
const layerFiles = new Set([
  'src/components/EmojiPicker.module.css',
  'src/components/GridOverlay.module.css',
  'src/components/MarkdownEditor.module.css',
  'src/components/WindowTitleBar.module.css',
  'src/components/markdownTypography.module.css',
  'src/app/shell/workspace.module.css',
  'src/features/mergeRequests/CodeGrid.module.css',
  'src/features/mergeRequests/DiscussionLayout.module.css',
  'src/features/mergeRequests/DiscussionList.module.css',
  'src/features/mergeRequests/FullFileView.module.css',
  'src/features/mergeRequests/MergeRequestChangesTab.module.css',
  'src/features/mergeRequests/MergeRequestOverviewTab.module.css',
  'src/features/mergeRequests/MergeRequestPreview.module.css',
  'src/features/mergeRequests/ThreadOutline.module.css',
  'src/features/projects/CommitHistory.module.css',
  'src/features/projects/ProjectOverview.module.css',
  'src/pages/FixtureApp.module.css',
])

export function cssViolations(source, relativePath, { typography = true, roles = false } = {}) {
  // Comments are blanked so their text is not read as CSS; newlines stay, so lines keep their numbers.
  const code = source.replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\n]/gu, ' '))
  const lineOf = (index) => source.slice(0, index).split('\n').length
  const marked = (index, mark) => {
    const line = lineOf(index)
    const lines = source.split('\n')
    return (lines[line - 1] ?? '').includes(mark) || (lines[line - 2] ?? '').includes(mark)
  }
  const file = relativePath.replaceAll('\\', '/')
  const allowsLayers = file.startsWith('src/ui/') || layerFiles.has(file)
  const violations = []
  const report = (index, message) => violations.push(`${relativePath}:${lineOf(index)}: ${message}`)

  const widths = new Set(Object.values(widthThresholds))
  for (const query of code.matchAll(/@(?:media|container)\b[^{]*/gu)) {
    if (query[0].includes('prefers-reduced-motion')) report(query.index, 'handle reduced motion in tokens.css')
    for (const width of query[0].matchAll(/(\d+(?:\.\d+)?)px/gu)) {
      if (!widths.has(Number(width[1]))) report(query.index, 'unknown threshold ' + width[0] + ', use widthThresholds in tokens.ts')
    }
  }

  for (const block of blocks(code)) {
    if (block.selector.startsWith('@')) continue
    const list = declarations(block)
    const get = (property) => list.find((declaration) => declaration.property === property)?.value
    const icon = /svg|icon/iu.test(block.selector)
    const centredRow = get('align-items') === 'center' && get('flex-wrap') !== 'wrap'
    const fixedHeight = px(get('height') ?? '') !== undefined
    const fixedWidth = px(get('width') ?? '') !== undefined
    const lineHeight = px(get('line-height') ?? '')

    for (const { property, value, index } of list) {
      const tokens = tokensOf(value)

      if (typography && roles) {
        if (/var\(\s*--text-/u.test(value)) report(index, `${property} ${value}; the --text-* properties are the type of the text roles, so use a role of src/ui/Text.tsx (or textClass from src/ui/textClass.ts) and keep only the placement here`)
        if ((property === 'font-family' || property === 'font') && value !== 'inherit') report(index, `${property} ${value}; the font comes from a text role of src/ui/Text.tsx (mono or Code for the code font), or inherit`)
      }

      if (typography) {
        if (property === 'font-size' && !(value === 'inherit' || value.startsWith('var('))) report(index, `font-size ${value}; use a text role's custom property (var(--…)) or inherit`)
        if ((property === 'font-family' || property === 'font') && !(value === 'inherit' || value.startsWith('var('))) report(index, `${property} ${value}; use a font custom property (var(--…)) or inherit`)
        if (property === 'font-weight' && /^[89]00$/u.test(value)) report(index, `font-weight ${value}; the app's text uses 400 to 700`)
        if (property === 'letter-spacing' && !(value === 'normal' || value === '0' || value.startsWith('var('))) report(index, `letter-spacing ${value}; use a text role's custom property (var(--…))`)
      }

      if (file !== 'src/ui/Scroll.module.css' && /^overflow(?:-[xy]|-inline|-block)?$/u.test(property) && /\b(auto|scroll)\b/iu.test(value)) {
        report(index, 'Use src/ui/Scroll for scrolling')
      }
      if (!allowsLayers && ((property === 'position' && /^(sticky|fixed)$/iu.test(value)) || (property === 'z-index' && value.startsWith('var(--z-')))) {
        report(index, property + ' is restricted to UI and named layer files')
      }
      if (property === 'z-index' && !/^var\(--z-[\w-]+\)$/u.test(value)) report(index, 'z-index ' + value + ', use a layer token')
      if (/^(?:animation|transition)(?:-|$)/u.test(property) && /(?:\d(?:ms|s)\b|\b(?:cubic-bezier|steps)\(|(?:^|\s)(?:linear|ease(?:-in|-out|-in-out)?)(?:$|[\s,]))/u.test(value)) {
        report(index, property + ' ' + value + ', use motion and easing tokens')
      }
      if (property === 'border-radius' && !tokens.every((token) => ['0', '50%', 'inherit'].includes(token) || token.startsWith('var('))) {
        report(index, `border-radius ${value}; use a radius token or 50%`)
      }

      if (property === 'line-height' && !(value === '1' || value === 'inherit' || value.startsWith('var(') || (px(value) !== undefined && px(value) % 4 === 0)) && !marked(index, 'grid-exempt')) {
        report(index, `line-height ${value}; use px in 4px steps (or 1 for a lone glyph)`)
      }

      if (/^(?:min-|max-)?(?:height|width)$/u.test(property) && icon && /^(?:height|width)$/u.test(property)) {
        const size = px(value)
        if (size !== undefined && !iconSizes.has(size)) report(index, `icon ${property} ${value}; use one of the icon sizes ${[...iconSizes].join(', ')}`)
        continue
      }
      if (/^(?:min-|max-)?(?:height|block-size)$/u.test(property) && !marked(index, 'grid-exempt')) {
        const size = px(value)
        if (/r?em$/u.test(value) || (size !== undefined && size >= 16 && size % 4 !== 0)) report(index, `${property} ${value}; use px in 4px steps (marks under 16px may be any size)`)
      }

      // Vertical and horizontal sides of the spacing properties.
      const sides = spacingSides(property, tokens)
      if (sides && !marked(index, 'grid-exempt')) {
        const isPadding = property.startsWith('padding')
        const verticalPadding = isPadding ? sides.vertical.reduce((sum, token) => sum + (px(token) ?? 0), 0) : 0
        // Padding inside a fixed height cannot move the rows after it, nor can padding that completes a
        // grid-sized line box (6px + 20px + 6px).
        const verticalFree = isPadding && (fixedHeight || (lineHeight !== undefined && lineHeight % 4 === 0 && sides.vertical.length === 2 && (lineHeight + verticalPadding) % 4 === 0))
        let reported = false
        for (const token of sides.vertical) {
          if (isFree(token)) continue
          const size = px(token)
          const off = /r?em$|^calc\(/u.test(token) || (size !== undefined && Math.abs(size) % 4 !== 0 && !(Math.abs(size) === 2 && isPadding && centredRow))
          if (off && !verticalFree) {
            report(index, `${property} ${value}; vertical lengths are px in 4px steps (2px padding only in a centred row that does not wrap)`)
            reported = true
            break
          }
        }
        for (const token of reported ? [] : sides.horizontal) {
          if (isFree(token)) continue
          const size = px(token)
          if (size !== undefined && size < 0) continue
          const off = /r?em$/u.test(token) || (size !== undefined && size % 4 !== 0 && size !== 2)
          if (off && !(isPadding && fixedWidth)) {
            report(index, `${property} ${value}; horizontal lengths are px in 4px steps, or 2px`)
            break
          }
        }
      }

      if (/^margin(?:-left|-right|-inline(?:-start|-end)?)?$/u.test(property) && !marked(index, 'edge-exempt')) {
        const horizontal = property === 'margin' ? [tokens[1] ?? tokens[0], tokens[3] ?? tokens[1] ?? tokens[0]] : tokens
        if (horizontal.some((token) => token.startsWith('-'))) report(index, `${property} ${value} pulls a control by hand; use Bar from ui/Row (the control declares --edge-inset)`)
      }

      if (!/^src[\\/]ui[\\/]/u.test(relativePath) && /^border(?:-(?:top|bottom|left|right|block|inline)(?:-(?:start|end))?)?(?:-(?:width|style|color))?$/u.test(property)
        && !tokens.every((token) => ['0', 'none', 'unset', 'initial', 'hidden'].includes(token))) {
        report(index, `${property} ${value}; draw lines with Surface, Stack or Divider in src/ui`)
      }
    }
  }
  return violations
}

/** The vertical and horizontal values of a spacing property, or undefined for another property. */
function spacingSides(property, tokens) {
  const [a, b = a, c = a, d = b] = tokens
  if (property === 'padding' || property === 'margin') return { vertical: [a, c], horizontal: [b, d] }
  if (/^(?:padding|margin)-(?:top|bottom)$/u.test(property)) return { vertical: [a], horizontal: [] }
  if (/^(?:padding|margin)-(?:left|right)$/u.test(property)) return { vertical: [], horizontal: [a] }
  if (/^(?:padding|margin)-block(?:-start|-end)?$/u.test(property)) return { vertical: tokens, horizontal: [] }
  if (/^(?:padding|margin)-inline(?:-start|-end)?$/u.test(property)) return { vertical: [], horizontal: tokens }
  if (property === 'gap') return { vertical: [a], horizontal: [tokens[1] ?? a] }
  if (property === 'row-gap') return { vertical: [a], horizontal: [] }
  if (property === 'column-gap') return { vertical: [], horizontal: [a] }
  return undefined
}
