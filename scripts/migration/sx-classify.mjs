import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import ts from 'typescript'

import { scanSources } from './base-ui-progress.mjs'

// Sorts every `sx` prop in src by how a codemod could turn it into CSS Modules (docs/base-ui-migration.md, s0-sx-classify):
//   static   only literal CSS values under CSS property names: copied into a CSS Module as they are
//   token    literals, but some read the MUI theme: palette names ('text.secondary'), spacing shorthands (p, mt, gap: 1),
//            typography variants: copied with a table from theme keys to the token CSS custom properties
//   helper   a call or spread of the app's style helpers (hairline, frame, edgeRow, firstLine, …) with literal arguments,
//            next to static or token values: rewritten to the helpers' CSS Modules from stage 1
//   dynamic  anything else: a value from props or state, a condition, a theme callback, a variable or another call.
//            Written by hand, with CSS custom properties or data attributes
// A prop is put in the last class any of its parts needs.

const CLASSES = ['static', 'token', 'helper', 'dynamic']
const HELPERS = new Set(['hairline', 'frame', 'panelFrame', 'edgeRow', 'firstLine', 'gridLine', 'merged', 'markdownBodySx', 'paneSx'])
const PALETTE = /^(?:primary|secondary|error|warning|info|success|text|background|action|divider|grey|common)(?:\.|$)/
const COLOR_KEYS = new Set(['color', 'bgcolor', 'backgroundColor', 'borderColor', 'fill', 'stroke', 'outlineColor', 'caretColor'])
// MUI system keys whose numbers are theme spacing. A shorthand name alone (p: 0) is renamed mechanically, so it stays static.
const SPACING_KEYS = /^(?:[mp][trblxy]?|margin\w*|padding\w*|gap|rowGap|columnGap|top|right|bottom|left)$/
const TOKEN_KEYS = new Set(['typography', 'fontFamily', 'fontSize', 'fontWeight', 'borderRadius', 'boxShadow', 'zIndex', 'transition'])

const worst = (a, b) => (CLASSES.indexOf(a) >= CLASSES.indexOf(b) ? a : b)

function literalValue(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return { kind: 'string', value: node.text }
  if (ts.isNumericLiteral(node)) return { kind: 'number', value: Number(node.text) }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return { kind: 'number', value: -Number(node.operand.text) }
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword || node.kind === ts.SyntaxKind.NullKeyword) return { kind: 'other' }
  return null
}

function propertyName(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text
  return null
}

function classifyValue(key, node) {
  const literal = literalValue(node)
  if (literal) {
    if (literal.kind === 'string' && COLOR_KEYS.has(key) && PALETTE.test(literal.value)) return 'token'
    if (literal.kind === 'string' && /border/i.test(key) && PALETTE.test(literal.value.split(' ').pop() ?? '')) return 'token'
    if (literal.kind === 'number' && SPACING_KEYS.test(key) && literal.value !== 0) return 'token'
    if (literal.kind === 'number' && key === 'borderRadius') return 'token'
    if (TOKEN_KEYS.has(key) && literal.kind === 'string' && !/^\d/.test(literal.value) && !literal.value.includes(' ')) return 'token'
    return 'static'
  }
  if (ts.isObjectLiteralExpression(node)) return classifyObject(node)
  if (ts.isArrayLiteralExpression(node)) return node.elements.reduce((acc, element) => worst(acc, classifyValue(key, element)), 'static')
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression?.(node)) return classifyValue(key, node.expression)
  if (isHelperCall(node)) return 'helper'
  return 'dynamic'
}

function isHelperCall(node) {
  if (ts.isIdentifier(node)) return HELPERS.has(node.text)
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !HELPERS.has(node.expression.text)) return false
  return node.arguments.every((argument) => literalValue(argument) || (ts.isObjectLiteralExpression(argument) && classifyObject(argument) !== 'dynamic'))
}

function classifyObject(node) {
  let result = 'static'
  for (const property of node.properties) {
    if (ts.isSpreadAssignment(property)) {
      result = worst(result, isHelperCall(property.expression) ? 'helper' : 'dynamic')
      continue
    }
    if (!ts.isPropertyAssignment(property)) return 'dynamic'
    const key = propertyName(property.name)
    if (key === null) return 'dynamic'
    result = worst(result, classifyValue(key, property.initializer))
    if (result === 'dynamic') return result
  }
  return result
}

export function classifySx(expression) {
  if (ts.isObjectLiteralExpression(expression)) return classifyObject(expression)
  if (ts.isArrayLiteralExpression(expression)) return expression.elements.reduce((acc, element) => worst(acc, classifySx(element)), 'static')
  if (isHelperCall(expression)) return 'helper'
  return 'dynamic'
}

export function sxProps(file) {
  const source = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true, file.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found = []
  const visit = (node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(source) === 'sx' && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      found.push({ path: file.path, line: line + 1, class: classifySx(node.initializer.expression) })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

const area = (file) => {
  const parts = file.split('/')
  if (parts[1] === 'components' && parts[2] === 'mock') return 'src/components/mock'
  if (parts[1] === 'features' && parts.length > 3) return `src/features/${parts[2]}`
  return parts.length > 2 ? `src/${parts[1]}` : 'src (root files)'
}

export function summarize(props) {
  const total = Object.fromEntries(CLASSES.map((name) => [name, 0]))
  const byArea = {}
  for (const prop of props) {
    total[prop.class] += 1
    const key = area(prop.path)
    byArea[key] ??= Object.fromEntries(CLASSES.map((name) => [name, 0]))
    byArea[key][prop.class] += 1
  }
  return { count: props.length, total, byArea }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const props = scanSources(root).flatMap(sxProps)
  if (process.argv.includes('--list')) {
    const only = process.argv[process.argv.indexOf('--list') + 1]
    for (const prop of props) if (!only || prop.class === only) console.log(`${prop.path}:${prop.line} ${prop.class}`)
  } else {
    const { count, total, byArea } = summarize(props)
    const share = (n) => `${n} (${Math.round((n / count) * 100)}%)`
    console.log(`sx props: ${count}`)
    for (const name of CLASSES) console.log(`  ${name}: ${share(total[name])}`)
    console.log('\nBy area (static / token / helper / dynamic):')
    for (const [key, value] of Object.entries(byArea).sort()) console.log(`  ${key}: ${CLASSES.map((name) => value[name]).join(' / ')}`)
  }
}
