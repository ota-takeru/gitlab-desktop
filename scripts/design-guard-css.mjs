// The design guard's rules for CSS (the CSS Modules under src): type, radii, spacing, line heights, heights,
// borders, negative side margins, icon sizes and row alignment. Raw colours are checked by design-guard.mjs
// for every file.
// A declaration is left alone when its line or the line before has the mark the rule names, with its reason:
// `grid-exempt` (grid and border rules), `edge-exempt` (negative side margins), `row-exempt` (row alignment).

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
export function cssViolations(source, relativePath, { typography = true, roles = false } = {}) {
  // Comments are blanked so their text is not read as CSS; newlines stay, so lines keep their numbers.
  const code = source.replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\n]/gu, ' '))
  const lineOf = (index) => source.slice(0, index).split('\n').length
  const marked = (index, mark) => {
    const line = lineOf(index)
    const lines = source.split('\n')
    return (lines[line - 1] ?? '').includes(mark) || (lines[line - 2] ?? '').includes(mark)
  }
  const violations = []
  const report = (index, message) => violations.push(`${relativePath}:${lineOf(index)}: ${message}`)

  for (const block of blocks(code)) {
    if (block.selector.startsWith('@')) continue
    const list = declarations(block)
    const get = (property) => list.find((declaration) => declaration.property === property)?.value
    const icon = /svg|icon/iu.test(block.selector)
    const column = /^column/u.test(get('flex-direction') ?? '')
    const centredRow = get('align-items') === 'center' && get('flex-wrap') !== 'wrap'
    const fixedHeight = px(get('height') ?? '') !== undefined
    const fixedWidth = px(get('width') ?? '') !== undefined
    const lineHeight = px(get('line-height') ?? '')
    const outOfFlow = /::(?:after|before)/u.test(block.selector) || /^(?:absolute|fixed)$/u.test(get('position') ?? '')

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

      if (property === 'border-radius' && !tokens.every((token) => ['0', '4px', '8px', '50%', 'inherit'].includes(token) || token.startsWith('var('))) {
        report(index, `border-radius ${value}; use 4px, 8px or 50%`)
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
        if (horizontal.some((token) => token.startsWith('-'))) report(index, `${property} ${value} pulls a control by hand; give its row edgeRow from ui/rows (the control declares --edge-inset)`)
      }

      if (/^border(?:-(?:top|bottom|left|right|block|inline)(?:-(?:start|end))?)?(?:-width)?$/u.test(property) && /^(?:[1-9]|0?\.\d*[1-9]|thin|medium|thick)/u.test(value) && !outOfFlow && !marked(index, 'grid-exempt')) {
        report(index, `${property} ${value}; a border adds to the box and moves the rows after it off the grid, so draw a divider on a pseudo-element (as hairline()) or a frame as an inset outline (as frame())`)
      }

      if (property === 'align-items' && value === 'baseline') report(index, 'baseline alignment; centre the row (align-items: center), see ui/rows')
      if (property === 'align-items' && /^(?:flex-)?start$/u.test(value) && !column && !marked(index, 'row-exempt')) {
        report(index, 'top alignment in a row; a mark beside content that wraps sits on its first line (ui/rows), so say so with a row-exempt mark and its reason')
      }
      if (property === 'display' && /^(?:inline-)?flex$/u.test(value) && !column && !get('align-items') && !marked(index, 'row-exempt')) {
        report(index, `a flex box that leaves its alignment unsaid; say align-items (a row centres)`)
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
