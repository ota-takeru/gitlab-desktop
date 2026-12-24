import { sharedVariables, widthThresholds } from '../src/tokens.ts'

// The design guard's rules for CSS (the CSS Modules under src): type, radii, spacing, line heights, heights,
// borders, negative side margins, icon sizes and row alignment. Raw colours are checked by design-guard.mjs
// for every file.
const iconTokens = Object.entries(sharedVariables()).filter(([name]) => name.startsWith('size-icon-'))
const iconVariables = new Set(iconTokens.map(([name]) => `var(--${name})`))
const px = (token) => (/^-?\d+(?:\.\d+)?px$/u.test(token) ? Number.parseFloat(token) : undefined)
const spaces = new Set(Object.keys(sharedVariables()).filter(name => name.startsWith('space-')))
// Keep calc() and var() intact, including nested fallback values.
function tokensOf(value) {
  const tokens = []
  let depth = 0
  let current = ''
  for (const char of value.replace(/!important/u, '').trim()) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (!depth && /\s/u.test(char)) {
      if (current) tokens.push(current)
      current = ''
    } else current += char
  }
  if (current) tokens.push(current)
  return tokens
}

const layoutSpace = /^(?:grid-rest|md-gap|md-heading-top|md-major-top|md-major-bottom|window-drag-gap|nav-controls-inset|nav-controls-reach|edge-inset|diff-summary-inset|indent)$/u
function validSpace(token) {
  if (['0', 'auto', 'inherit', 'calc(var(--stack-depth) * var(--space-1))'].includes(token)) return true
  const expression = token.replace(/var\(--([\w-]+)\)/gu, (_, name) => spaces.has(name) || layoutSpace.test(name) ? 'S' : '?')
    .replace(/var\(--([\w-]+),\s*(?:0px|S)\)/gu, (_, name) => layoutSpace.test(name) ? 'S' : '?')
  return expression === 'S' || (/^calc\([S\d\s+*/.-]+\)$/u.test(expression) && expression.includes('S'))
}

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
  'src/app/stack/ScreenStack.module.css',
  'src/features/mergeRequests/MergeRequestTabs.module.css',
  'src/components/EmojiPicker.module.css',
  'src/components/GridOverlay.module.css',
  'src/components/MarkdownEditor.module.css',
  'src/components/WindowTitleBar.module.css',
  'src/components/markdownTypography.module.css',
  'src/app/shell/NavigationControls.module.css',
  'src/app/shell/workspace.module.css',
  'src/features/mergeRequests/CodeGrid.module.css',
  'src/features/mergeRequests/DiscussionLayout.module.css',
  'src/features/mergeRequests/DiscussionList.module.css',
  'src/features/mergeRequests/FullFileView.module.css',
  'src/features/mergeRequests/MergeRequestChangesTab.module.css',
  'src/features/mergeRequests/MergeRequestList.module.css', // Sticky approval filter above the rows.
  'src/features/mergeRequests/MergeRequestDescription.module.css',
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
  const file = relativePath.replaceAll('\\', '/')
  const allowsLayers = file.startsWith('src/ui/') || layerFiles.has(file)
  const violations = []
  const report = (index, message) => violations.push(`${relativePath}:${lineOf(index)}: ${message}`)

  const rings = [...code.matchAll(/:focus-visible\b/gu)]
  for (const match of rings.slice(file === 'src/ui/global.css' ? 1 : 0)) {
    report(match.index, 'keep the focus ring in src/ui/global.css and set --focus-offset on the control')
  }
  if (file.startsWith('src/ui/') && file.endsWith('.module.css')) {
    for (const match of code.matchAll(/color-mix\(|\[data-theme\b/gu)) report(match.index, 'use the theme and tone tokens in tokens.css')
  }

  const widths = new Set(Object.values(widthThresholds))
  for (const query of code.matchAll(/@(?:media|container)\b[^{]*/gu)) {
    if (!file.startsWith('src/ui/') && /^@media\b.*\bwidth\b/su.test(query[0])) report(query.index, 'use @container for available width outside src/ui')
    if (query[0].includes('prefers-reduced-motion')) report(query.index, 'handle reduced motion in tokens.css')
    for (const width of query[0].matchAll(/(\d+(?:\.\d+)?)px/gu)) {
      if (!widths.has(Number(width[1]))) report(query.index, 'unknown threshold ' + width[0] + ', use widthThresholds in tokens.ts')
    }
  }

  for (const block of blocks(code)) {
    if (block.selector.startsWith('@')) continue
    const list = declarations(block)
    const icon = /svg|icon/iu.test(block.selector)
    for (const { property, value, index } of list) {
      if (property === '--icon-size' && !iconVariables.has(value)) report(index, `--icon-size ${value}; use a size-icon token`)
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

      if (property === 'line-height' && !(value === '1' || value === 'inherit' || value.startsWith('var(') || (px(value) !== undefined && px(value) % 4 === 0))) {
        report(index, `line-height ${value}; use px in 4px steps (or 1 for a lone glyph)`)
      }

      if (/^(?:min-|max-)?(?:height|width)$/u.test(property) && icon && /^(?:height|width)$/u.test(property)) {
        if (px(value) !== undefined) report(index, 'icon ' + property + ' ' + value + '; use a size-icon token')
        continue
      }
      if (/^(?:min-|max-)?(?:height|block-size)$/u.test(property)) {
        const size = px(value)
        if (/r?em$/u.test(value) || (size !== undefined && size >= 16 && size % 4 !== 0)) report(index, `${property} ${value}; use px in 4px steps (marks under 16px may be any size)`)
      }

      if (property === 'grid-template-columns' && /\b[1-9]\d*px\b/u.test(value)) report(index, 'use column width tokens for grid tracks')
      if (file.startsWith('src/ui/') && /^(?:min-)?height$/u.test(property) && px(value) >= 20) report(index, 'use a size token for control height')
      const sides = spacingSides(property, tokens)
      if (sides) {
        if (!file.startsWith('src/ui/') && property.startsWith('margin') && sides.horizontal.some(token => /^-|^calc\(\s*-|\s-\s/u.test(token))) {
          report(index, property + ' ' + value + ' pulls a control by hand; keep negative side margins in src/ui')
        } else if (!tokens.every(validSpace)) {
          report(index, property + ' ' + value + '; use spacing tokens from var(--space-…)')
        }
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
