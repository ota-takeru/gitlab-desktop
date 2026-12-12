// Codemod for stage 3 (D4 of docs/base-ui-migration.md): converts MUI's layout and text components and literal
// `sx` props to plain elements with classes in a CSS Module beside the file.
//
// It rewrites:
// - Box, Stack, Typography, Paper, Divider and Avatar to the element MUI rendered (`component`, or the variant's
//   element for Typography), with one class that holds what MUI drew for the props (Stack's direction and
//   spacing, Typography's variant, colour and noWrap, Paper's surface and elevation, Divider's line, Avatar's
//   circle) followed by the `sx` values. Paper's outlined frame and Divider's line use src/ui/lines.
// - an `sx` on any other element (an icon) to a className.
// An `sx` converts when every value is a literal: spacing numbers become multiples of 8px, palette names the token
// custom properties (src/ui/tokens.css), `X.fontSize` the text roles' sizes, sizes up to 1 percentages,
// breakpoint objects media queries, and nested selectors rules of their own. Identical rules in a file share
// a class.
// It lists for hand rewriting: an `sx` with a value from props, state, a condition, a spread or a call; a prop it
// does not know; Collapse, Fade, Card and CardContent; and a selector that names an MUI class.
//
// The classes go to the CSS Module the file already imports as `styles`, or to `<file>.module.css`. The design
// guard's CSS rules (scripts/design-guard-css.mjs) are run on the result: with `--exempt "<reason>"` a declaration
// they reject for the grid, row alignment or a pulled edge gets the guard's mark with that reason; without it, such
// declarations are listed. Type rules are listed unless the file is a development-only screen.
//
// Usage: node scripts/migration/codemods/layout.mjs <file or directory>... [--exempt "<reason>"] [--dry-run]
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { cssViolations } from '../../design-guard-css.mjs'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const ts = createRequire(join(root, 'package.json'))('typescript')

const LAYOUT = { Box: 'box', Stack: 'stack', Typography: 'text', Paper: 'paper', Divider: 'divider', Avatar: 'avatar' }
const HAND = new Set(['Collapse', 'Fade', 'Card', 'CardContent'])

// MUI's palette names, as the token custom properties of src/ui/tokens.css (the MUI theme of src/theme.ts reads the same tokens).
const PALETTE = {
  'background.paper': 'surface', 'background.default': 'canvas',
  'text.primary': 'ink', 'text.secondary': 'ink-muted', 'text.disabled': 'ink-disabled', 'text.body': 'ink-body',
  textPrimary: 'ink', textSecondary: 'ink-muted', textDisabled: 'ink-disabled',
  divider: 'border',
  'action.hover': 'hover', 'action.selected': 'selected', 'action.focus': 'focus', 'action.disabled': 'disabled', 'action.disabledBackground': 'disabled-background',
  primary: 'primary', 'primary.main': 'primary', 'primary.contrastText': 'on-main',
  secondary: 'accent', 'secondary.main': 'accent', 'secondary.contrastText': 'on-main',
  success: 'success', 'success.main': 'success', warning: 'warning', 'warning.main': 'warning', error: 'error', 'error.main': 'error', info: 'info', 'info.main': 'info',
  'surface.nav': 'nav', 'surface.list': 'list', 'surface.raised': 'raised', 'surface.selected': 'selected', 'surface.borderStrong': 'border-strong', 'surface.inputBorder': 'input-border',
  'fill.primary': 'primary-fill', 'fill.primaryHover': 'primary-fill-hover', 'fill.primaryText': 'on-fill',
  'diff.text': 'diff-text', 'diff.addedBackground': 'diff-added-background', 'diff.deletedBackground': 'diff-deleted-background', 'diff.addedText': 'diff-added-text', 'diff.deletedText': 'diff-deleted-text',
}
const COLOR_KEYS = new Set(['color', 'bgcolor', 'backgroundColor', 'borderColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor'])
const SPACING = { m: ['margin'], mt: ['margin-top'], mr: ['margin-right'], mb: ['margin-bottom'], ml: ['margin-left'], mx: ['margin-left', 'margin-right'], my: ['margin-top', 'margin-bottom'], p: ['padding'], pt: ['padding-top'], pr: ['padding-right'], pb: ['padding-bottom'], pl: ['padding-left'], px: ['padding-left', 'padding-right'], py: ['padding-top', 'padding-bottom'] }
const SPACING_PROPERTIES = /^(?:margin|padding)(?:Top|Right|Bottom|Left|Inline|Block|InlineStart|InlineEnd|BlockStart|BlockEnd)?$|^(?:gap|rowGap|columnGap)$/u
const SIZING = new Set(['width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight'])
const BORDERS = new Set(['border', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft'])
const UNITLESS = new Set(['flex', 'flexGrow', 'flexShrink', 'opacity', 'zIndex', 'fontWeight', 'lineHeight', 'order', 'WebkitLineClamp', 'gridRow', 'gridColumn', 'zoom', 'scale'])
const BREAKPOINTS = { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 }
const SHADOWS = { 0: 'none', 1: 'var(--shadow-thumb)', 2: 'var(--shadow-raised)' }

// Typography's variants as MUI drew them with the app's theme: the token sizes, lines, weights and letter spacing.
const variant = (name, { weight = '400', spacing, family = 'var(--font-sans)', extra = [] } = {}) => [
  ['font-family', family], ['font-weight', weight], ['font-size', `var(--text-${name}-size)`], ['line-height', `var(--text-${name}-line)`],
  ...(spacing === undefined ? [] : [['letter-spacing', spacing]]), ...extra,
]
const VARIANTS = {
  body1: { tag: 'p', css: variant('body1') },
  body2: { tag: 'p', css: variant('body2') },
  caption: { tag: 'span', css: variant('caption', { spacing: 'var(--text-meta-spacing)' }) },
  overline: { tag: 'span', css: variant('overline', { weight: 'var(--text-group-label-weight)', spacing: 'var(--text-group-label-spacing)', extra: [['text-transform', 'uppercase']] }) },
  subtitle1: { tag: 'h6', css: variant('subtitle1', { weight: 'var(--text-item-title-weight)' }) },
  h1: { tag: 'h1', css: variant('h1', { weight: 'var(--text-pane-title-weight)', spacing: 'var(--text-pane-title-spacing)' }) },
  h2: { tag: 'h2', css: variant('h2', { weight: 'var(--text-section-heading-weight)', spacing: 'var(--text-section-heading-spacing)' }) },
  h3: { tag: 'h3', css: variant('h3', { weight: 'var(--text-section-subheading-weight)' }) },
  code: { tag: 'span', css: [['font-family', 'var(--font-code)'], ['font-size', 'var(--text-code-size)'], ['line-height', 'var(--text-code-line)']] },
}

const kebab = (name) => name.replace(/^Webkit/u, '-webkit-').replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)
const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
const openingOf = (node) => (ts.isJsxElement(node) ? node.openingElement : node)

class Hand extends Error {}

function literal(node) {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return literal(node.expression)
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return -Number(node.operand.text)
  throw new Hand(`value \`${node.getText()}\` is not a literal`)
}

const px = (value) => `${Number(value.toFixed(4))}px`
const spacing = (value) => (typeof value === 'number' ? (value === 0 ? '0' : px(value * 8)) : value)

/** One sx entry as CSS declarations. */
function declarationsOf(key, value) {
  const palette = (text) => (PALETTE[text] ? `var(--${PALETTE[text]})` : text)
  if (SPACING[key]) return SPACING[key].map((property) => [property, spacing(value)])
  if (SPACING_PROPERTIES.test(key)) return [[kebab(key), spacing(value)]]
  if (key === 'bgcolor') return [['background-color', palette(value)]]
  if (COLOR_KEYS.has(key)) {
    if (typeof value === 'string' && /^[a-z]+\.[a-zA-Z]+$/u.test(value) && !PALETTE[value]) throw new Hand(`palette name ${value} has no token`)
    return [[kebab(key), palette(value)]]
  }
  if (BORDERS.has(key)) return [[kebab(key), typeof value === 'number' ? (value === 0 ? '0' : `${value}px solid`) : value]]
  if (key === 'borderRadius') return [['border-radius', typeof value === 'number' ? (value === 0 ? '0' : px(value * 4)) : value]]
  if (SIZING.has(key) && typeof value === 'number') return [[kebab(key), value > 0 && value <= 1 ? `${value * 100}%` : value === 0 ? '0' : px(value)]]
  if (key === 'fontSize' && typeof value === 'string' && value.endsWith('.fontSize')) return [['font-size', `var(--text-${kebab(value.slice(0, -'.fontSize'.length))}-size)`]]
  if (key === 'fontWeight' && typeof value === 'string' && value.startsWith('fontWeight')) {
    const weights = { fontWeightBold: 'var(--text-bold-weight)', fontWeightRegular: '400', fontWeightMedium: '500', fontWeightLight: '300' }
    if (!weights[value]) throw new Hand(`font weight ${value}`)
    return [['font-weight', weights[value]]]
  }
  if (key === 'fontFamily' && value === 'code.fontFamily') return [['font-family', 'var(--font-code)']]
  if (key === 'fontFamily' && value === 'fontFamily') return [['font-family', 'var(--font-sans)']]
  if (key === 'typography') {
    if (!VARIANTS[value]) throw new Hand(`typography ${value}`)
    return VARIANTS[value].css
  }
  if (key === 'boxShadow' && typeof value === 'number') {
    if (!SHADOWS[value]) throw new Hand(`shadow ${value}`)
    return [['box-shadow', SHADOWS[value]]]
  }
  if (typeof value === 'number') return [[kebab(key), UNITLESS.has(key) || value === 0 ? String(value) : px(value)]]
  return [[kebab(key), value]]
}

/** A rule: declarations as a Map, and nested rules keyed by selector (`&…`) or at-rule. */
const emptyRule = () => ({ declarations: new Map(), nested: new Map() })

function put(rule, entries) {
  for (const [property, value] of entries) {
    rule.declarations.delete(property)
    rule.declarations.set(property, value)
  }
}

function nestedRule(rule, key) {
  if (!rule.nested.has(key)) rule.nested.set(key, emptyRule())
  return rule.nested.get(key)
}

/** Adds an sx object literal to a rule. */
function addSx(rule, node) {
  if (ts.isParenthesizedExpression(node)) return addSx(rule, node.expression)
  if (!ts.isObjectLiteralExpression(node)) throw new Hand(`sx \`${node.getText().slice(0, 60)}\` is not an object literal`)
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) throw new Hand(`sx entry \`${property.getText().slice(0, 60)}\``)
    const name = property.name
    const key = ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) ? name.text : undefined
    if (key === undefined) throw new Hand(`sx key \`${name.getText()}\``)
    if (/Mui[A-Z]/u.test(key)) throw new Hand(`selector ${key} names an MUI class`)
    const value = property.initializer
    if (key.startsWith('@') || key.includes('&') || key.startsWith(':')) {
      addSx(nestedRule(rule, key.startsWith(':') ? `&${key}` : key), value)
      continue
    }
    if (ts.isObjectLiteralExpression(value)) {
      // A breakpoint object.
      for (const entry of value.properties) {
        const breakpoint = entry.name?.getText()
        if (!ts.isPropertyAssignment(entry) || !(breakpoint in BREAKPOINTS)) throw new Hand(`sx value of ${key} is an object that is not a breakpoint object`)
        const target = BREAKPOINTS[breakpoint] === 0 ? rule : nestedRule(rule, `@media (min-width: ${BREAKPOINTS[breakpoint]}px)`)
        put(target, declarationsOf(key, literal(entry.initializer)))
      }
      continue
    }
    put(rule, declarationsOf(key, literal(value)))
  }
}

const PASS = /^(?:aria-|data-|on[A-Z])/u
const PASS_NAMES = new Set(['id', 'key', 'ref', 'role', 'title', 'className', 'style', 'children', 'dangerouslySetInnerHTML', 'alt', 'src', 'loading', 'tabIndex', 'htmlFor', 'href', 'target', 'rel', 'hidden', 'lang', 'dir', 'draggable', 'type', 'name', 'value'])

const stringProp = (attribute) => {
  if (!attribute.initializer) return true
  if (ts.isStringLiteral(attribute.initializer)) return attribute.initializer.text
  const expression = attribute.initializer.expression
  if (expression) return literal(expression)
  throw new Hand(`prop ${attribute.name.getText()}`)
}

/** What MUI drew for a layout component's own props: the element, the base rule, helper classes, and the props it consumed. */
function base(kind, props) {
  const rule = emptyRule()
  const helpers = []
  const used = new Set(['sx'])
  const take = (name) => {
    used.add(name)
    return props.has(name) ? stringProp(props.get(name)) : undefined
  }
  const component = take('component')
  if (component !== undefined && typeof component !== 'string') throw new Hand('component is not a string')
  let tag = component ?? 'div'
  let stackGap
  if (kind === 'stack') {
    const direction = props.get('direction')
    used.add('direction')
    put(rule, [['display', 'flex']])
    if (direction?.initializer && ts.isJsxExpression(direction.initializer) && ts.isObjectLiteralExpression(direction.initializer.expression)) {
      put(rule, [['flex-direction', 'column']])
      for (const entry of direction.initializer.expression.properties) {
        const breakpoint = entry.name?.getText()
        if (!ts.isPropertyAssignment(entry) || !(breakpoint in BREAKPOINTS)) throw new Hand('direction is not a breakpoint object')
        const target = BREAKPOINTS[breakpoint] === 0 ? rule : nestedRule(rule, `@media (min-width: ${BREAKPOINTS[breakpoint]}px)`)
        put(target, [['flex-direction', literal(entry.initializer)]])
      }
    } else {
      put(rule, [['flex-direction', direction ? stringProp(direction) : 'column']])
    }
    const gap = take('spacing')
    if (gap !== undefined) stackGap = spacing(gap)
    if (take('useFlexGap') === false) throw new Hand('useFlexGap={false}')
  } else if (kind === 'text') {
    const name = take('variant') ?? 'body1'
    if (!VARIANTS[name]) throw new Hand(`Typography variant ${name}`)
    tag = component ?? VARIANTS[name].tag
    put(rule, [['margin', '0'], ...VARIANTS[name].css])
    const color = take('color')
    if (color !== undefined) {
      if (!PALETTE[color]) throw new Hand(`Typography color ${color}`)
      put(rule, [['color', `var(--${PALETTE[color]})`]])
    }
    if (take('noWrap')) put(rule, [['overflow', 'hidden'], ['text-overflow', 'ellipsis'], ['white-space', 'nowrap']])
    const align = take('align')
    if (align !== undefined) put(rule, [['text-align', align]])
    if (take('gutterBottom')) put(rule, [['margin-bottom', '0.35em']])
  } else if (kind === 'paper') {
    const look = take('variant') ?? 'elevation'
    const elevation = take('elevation') ?? 1
    const square = take('square')
    put(rule, [['background-color', 'var(--surface)'], ['color', 'var(--ink)']])
    if (!square) put(rule, [['border-radius', '4px']])
    if (look === 'outlined') {
      helpers.push(['lines', 'panelFrame()'])
    } else {
      if (!SHADOWS[elevation]) throw new Hand(`Paper elevation ${elevation}`)
      put(rule, [['box-shadow', SHADOWS[elevation]]])
    }
  } else if (kind === 'divider') {
    tag = component ?? 'hr'
    if (take('orientation') === 'vertical' || take('flexItem')) throw new Hand('vertical Divider')
    put(rule, [['border', '0'], ['flex-shrink', '0'], ['height', '0'], ['margin', '0']])
    helpers.push(['lines', "hairline('top')"])
  } else if (kind === 'avatar') {
    put(rule, [['position', 'relative'], ['display', 'flex'], ['align-items', 'center'], ['justify-content', 'center'], ['flex-shrink', '0'], ['width', '40px'], ['height', '40px'], ['font-family', 'var(--font-sans)'], ['font-size', '1.25rem'], ['line-height', '1'], ['border-radius', '50%'], ['overflow', 'hidden'], ['user-select', 'none'], ['color', 'var(--canvas)']])
  }
  for (const name of props.keys()) {
    if (!used.has(name) && !PASS.test(name) && !PASS_NAMES.has(name)) throw new Hand(`prop ${name}`)
  }
  return { tag, rule, helpers, used, gap: stackGap }
}

function serialize(rule) {
  const block = (r) => [...r.declarations].map(([property, value]) => `${property}:${value}`).join(';')
  return `${block(rule)}|${[...rule.nested].map(([key, r]) => `${key}{${serialize(r)}}`).join('')}`
}

/** CSS text for a class. */
function css(name, rule) {
  const out = []
  const write = (selector, r, indent = '') => {
    if (r.declarations.size === 0) return
    out.push(`${indent}${selector} {`, ...[...r.declarations].map(([property, value]) => `${indent}  ${property}: ${value};`), `${indent}}`)
  }
  // A class named in an sx selector is a global class name, which a CSS Module would rename.
  const global = (key) => key.replace(/\.([A-Za-z_][\w-]*)/gu, ':global(.$1)')
  const nestedOut = (r, selector, indent) => {
    write(selector, r, indent)
    // MUI writes the breakpoints first, from the smallest, then the other nested rules in their order.
    const minWidth = (key) => Number(/^@media \(min-width: (\d+)px\)$/u.exec(key)?.[1] ?? Infinity)
    const ordered = [...r.nested].map((entry, index) => [entry, index]).sort(([[a], i], [[b], j]) => minWidth(a) - minWidth(b) || i - j).map(([entry]) => entry)
    for (const [key, inner] of ordered) {
      if (key.startsWith('@')) {
        out.push(`${indent}${key} {`)
        nestedOut(inner, selector, `${indent}  `)
        out.push(`${indent}}`)
      } else {
        nestedOut(inner, key.includes('&') ? global(key).replaceAll('&', selector) : `${selector} ${global(key)}`, indent)
      }
    }
  }
  nestedOut(rule, `.${name}`, '')
  return out.join('\n')
}

function specifier(file, target) {
  const path = relative(dirname(file), target).split(sep).join('/')
  return path.startsWith('.') ? path : `./${path}`
}

function convertFile(file, options) {
  const source = readFileSync(file, 'utf8')
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const muiNames = new Map()
  let stylesName
  let stylesPath
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    const module = statement.moduleSpecifier.text
    const name = statement.importClause?.name?.text
    const match = /^@mui\/material\/(\w+)$/u.exec(module)
    if (match && name) muiNames.set(name, match[1])
    if (module.endsWith('.module.css') && name === 'styles') {
      stylesName = name
      stylesPath = join(dirname(file), module)
    }
  }
  stylesName ??= 'styles'
  const createdStyles = !stylesPath
  stylesPath ??= join(dirname(file), `${basename(file).replace(/\.tsx$/u, '')}.module.css`)

  const edits = []
  const rewritten = []
  const hand = []
  const classes = new Map()
  const counters = {}
  const helperImports = new Set()
  const line = (node) => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1

  const classFor = (prefix, rule) => {
    const key = serialize(rule)
    if (!classes.has(key)) {
      counters[prefix] = (counters[prefix] ?? 0) + 1
      classes.set(key, { name: `${prefix}${counters[prefix]}`, rule })
    }
    return classes.get(key).name
  }

  const visit = (node) => {
    if (isElement(node)) {
      const opening = openingOf(node)
      const tagName = opening.tagName.getText(sourceFile)
      const component = muiNames.get(tagName)
      const props = new Map()
      for (const attribute of opening.attributes.properties) if (ts.isJsxAttribute(attribute)) props.set(attribute.name.getText(sourceFile), attribute)
      const sx = props.get('sx')
      if (component && HAND.has(component)) {
        hand.push(`${line(node)}: ${tagName} (${component}) is rewritten by hand`)
      } else if ((component && LAYOUT[component]) || sx) {
        try {
          const kind = component ? LAYOUT[component] : undefined
          const made = kind ? base(kind, props) : { tag: tagName, rule: emptyRule(), helpers: [], used: new Set(['sx']) }
          if (sx) {
            const expression = sx.initializer && ts.isJsxExpression(sx.initializer) ? sx.initializer.expression : undefined
            if (!expression) throw new Hand('sx without an expression')
            addSx(made.rule, expression)
          }
          // Stack's spacing comes after the sx, so it outranks an sx row or column gap.
          if (made.gap) put(made.rule, [['gap', made.gap]])
          const prefix = kind ?? (/Icon$/u.test(tagName) ? 'icon' : tagName.toLowerCase())
          const parts = []
          const existing = props.get('className')
          if (existing) {
            if (ts.isStringLiteral(existing.initializer)) parts.push(existing.initializer.text)
            else parts.push(`\${${existing.initializer.expression.getText(sourceFile)}}`)
          }
          for (const [module, call] of made.helpers) {
            helperImports.add(`${module}:${call.replace(/\(.*$/u, '')}`)
            parts.push(`\${${call}}`)
          }
          if (made.rule.declarations.size > 0 || made.rule.nested.size > 0) parts.push(`\${${stylesName}.${classFor(prefix, made.rule)}}`)
          const className = parts.length === 0 ? undefined : parts.length === 1 && parts[0].startsWith('${') && parts[0].endsWith('}') && !parts[0].slice(2).includes('${')
            ? `{${parts[0].slice(2, -1)}}`
            : parts.length === 1 && !parts[0].includes('${') ? `"${parts[0]}"` : `{\`${parts.join(' ')}\`}`
          // Drop the consumed props and the old className; put the className where sx (or the first dropped prop) was.
          const dropped = opening.attributes.properties.filter((attribute) => ts.isJsxAttribute(attribute) && (made.used.has(attribute.name.getText(sourceFile)) || attribute.name.getText(sourceFile) === 'className'))
          dropped.forEach((attribute, index) => {
            const start = attribute.getFullStart()
            const leading = source.slice(start, attribute.getStart(sourceFile))
            edits.push({ start, end: attribute.end, text: index === 0 && className ? `${leading}className=${className}` : '' })
          })
          if (dropped.length === 0 && className) edits.push({ start: opening.tagName.end, end: opening.tagName.end, text: ` className=${className}` })
          if (kind) {
            edits.push({ start: opening.tagName.getStart(sourceFile), end: opening.tagName.end, text: made.tag })
            if (ts.isJsxElement(node)) edits.push({ start: node.closingElement.tagName.getStart(sourceFile), end: node.closingElement.tagName.end, text: made.tag })
          }
          rewritten.push(`${line(node)}: ${tagName} -> <${made.tag}>`)
        } catch (error) {
          if (!(error instanceof Hand)) throw error
          hand.push(`${line(node)}: ${tagName}: ${error.message}`)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  if (edits.length === 0) return { rewritten, hand, notes: [] }

  // Edits never overlap except a tag rename inside a dropped range, which cannot happen (props follow the tag).
  edits.sort((a, b) => b.start - a.start || b.end - a.end)
  let output = source
  for (const edit of edits) output = output.slice(0, edit.start) + edit.text + output.slice(edit.end)

  // Imports: the CSS Module, the line helpers, and MUI imports no longer used.
  const additions = []
  if (createdStyles && classes.size > 0) additions.push(`import ${stylesName} from './${basename(stylesPath)}'`)
  const helperNames = [...helperImports].map((entry) => entry.split(':')[1])
  if (helperNames.length > 0) {
    const linesPath = specifier(file, join(root, 'src', 'ui', 'lines'))
    const existing = new RegExp(`import \\{([^}]*)\\} from '${linesPath.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&')}'`, 'u').exec(output)
    if (existing) {
      const names = new Set([...existing[1].split(',').map((name) => name.trim()).filter(Boolean), ...helperNames])
      output = output.replace(existing[0], `import { ${[...names].sort().join(', ')} } from '${linesPath}'`)
    } else {
      additions.push(`import { ${[...new Set(helperNames)].sort().join(', ')} } from '${linesPath}'`)
    }
  }
  if (additions.length > 0) {
    // After the last import of the edited text, found again since the edits moved it.
    const reparsed = ts.createSourceFile(file, output, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const lastImport = reparsed.statements.filter(ts.isImportDeclaration).pop()
    const at = lastImport ? lastImport.end : 0
    output = `${output.slice(0, at)}\n${additions.join('\n')}${output.slice(at)}`
  }
  for (const [name] of muiNames) {
    const importLine = new RegExp(`^import ${name} from '@mui/material/\\w+'\\r?\\n`, 'mu')
    const rest = output.replace(importLine, '')
    if (!new RegExp(`\\b${name}\\b`, 'u').test(rest)) output = rest
  }

  // The CSS Module, with the guard's marks or a list of what it rejects.
  const notes = []
  if (classes.size > 0) {
    const previous = existsSync(stylesPath) ? readFileSync(stylesPath, 'utf8') : ''
    let added = [...classes.values()].map(({ name, rule }) => css(name, rule)).join('\n\n')
    const relativeCss = relative(root, stylesPath)
    const developmentOnly = relativeCss.startsWith(join('src', 'components', 'mock')) && !relativeCss.endsWith('MockMarkdown.module.css')
    const violations = cssViolations(added, relativeCss, { typography: !developmentOnly })
    const lines = added.split('\n')
    for (const violation of violations) {
      const [, lineText, message] = /:(\d+): (.*)$/u.exec(violation)
      const index = Number(lineText) - 1
      // Baseline alignment, radii and type values take no mark.
      const mark = /^(?:baseline|border-radius)/u.test(message) ? undefined : /alignment|flex box/u.test(message) ? 'row-exempt' : /pulls a control/u.test(message) ? 'edge-exempt' : /^(?:font|letter)/u.test(message) ? undefined : 'grid-exempt'
      if (mark && options.exempt) {
        if (!lines[index].includes(mark)) lines[index] = `${lines[index]} /* ${mark}: ${options.exempt} */`
      } else {
        notes.push(`${relativeCss}: ${lines[index].trim()} (${message})`)
      }
    }
    added = lines.join('\n')
    if (!options.dryRun) writeFileSync(stylesPath, previous ? `${previous.replace(/\s*$/u, '')}\n\n${added}\n` : `${added}\n`)
  }
  if (!options.dryRun) writeFileSync(file, output)
  return { rewritten, hand, notes }
}

function filesOf(path) {
  if (statSync(path).isDirectory()) return readdirSync(path).flatMap((entry) => filesOf(join(path, entry)))
  return path.endsWith('.tsx') && !/\.test\.tsx$/u.test(path) ? [path] : []
}

const args = process.argv.slice(2)
const options = { dryRun: args.includes('--dry-run'), exempt: args.includes('--exempt') ? args[args.indexOf('--exempt') + 1] : undefined }
const paths = args.filter((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--exempt')
if (paths.length === 0) {
  console.error('Usage: node scripts/migration/codemods/layout.mjs <file or directory>... [--exempt "<reason>"] [--dry-run]')
  process.exit(1)
}
for (const file of paths.flatMap((path) => filesOf(join(process.cwd(), path)))) {
  const { rewritten, hand, notes } = convertFile(file, options)
  if (rewritten.length + hand.length + notes.length === 0) continue
  const name = relative(root, file).split(sep).join('/')
  console.log(`${name}: ${rewritten.length} rewritten, ${hand.length} by hand`)
  for (const entry of rewritten) console.log(`  rewritten ${entry}`)
  for (const entry of hand) console.log(`  by hand   ${entry}`)
  for (const entry of notes) console.log(`  guard     ${entry}`)
}
