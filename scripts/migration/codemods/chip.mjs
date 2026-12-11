// Codemod for s2-actions-calls (D4 step 1 of docs/base-ui-migration.md): rewrites MUI Chip and StatusPill call
// sites to src/ui/Tag and src/ui/CountBadge (docs/base-ui-target-api.md, Tag and CountBadge).
//
// It rewrites:
// - a Chip with color="primary" and no variant, which shows a count, to CountBadge: label to count, aria-label
//   to label;
// - any other Chip to Tag: color to tone (default is neutral, secondary is merged), no variant to filled,
//   variant="outlined" and size="small" dropped, clickable dropped (onClick makes a tag pressable),
//   sx={{ maxWidth: '100%' }} dropped (MUI's Chip has it already); in the dev-only mock screens, an sx that
//   only sets the font size and the height is dropped;
// - StatusPill to Tag: a literal tone default to neutral and secondary to merged, size and subtle dropped (every
//   StatusPill was outlined); the type StatusTone to TagTone.
// It leaves for hand rewriting: a Chip with aria-pressed (ToggleChip), onDelete or deleteIcon (Tag's onRemove),
// a color or variant that is not a literal, any other sx, a spread, and a StatusPill with subtle={false}.
// Those keep their props under the new name, so the type check finds them. LabelChip is rewritten by hand.
//
// Usage: node scripts/migration/codemods/chip.mjs [--dry-run]. It prints both lists.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const ts = createRequire(join(root, 'package.json'))('typescript')

const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
const opening = (node) => ts.isJsxElement(node) ? node.openingElement : node
const attributes = (node) => opening(node).attributes.properties
const attribute = (node, name) => attributes(node).find((item) => ts.isJsxAttribute(item) && item.name.getText() === name)

const tones = { '"default"': null, '"primary"': 'primary', '"secondary"': 'merged', '"success"': 'success', '"warning"': 'warning', '"error"': 'error', '"info"': 'info' }
const mockSx = /^(fontSize:'caption\.fontSize'|height:\d+)$/u

function specifier(file, target) {
  const path = relative(dirname(join(root, file)), join(root, target)).split(sep).join('/')
  return path.startsWith('.') ? path : `./${path}`
}

/** The entries of an object literal sx as `key:value` with no spaces, or undefined when it is not one. */
function sxEntries(initializer) {
  const expression = initializer && ts.isJsxExpression(initializer) ? initializer.expression : undefined
  if (!expression || !ts.isObjectLiteralExpression(expression)) return undefined
  const entries = []
  for (const property of expression.properties) {
    if (!ts.isPropertyAssignment(property)) return undefined
    entries.push(`${property.name.getText()}:${property.initializer.getText()}`.replace(/\s+/gu, ''))
  }
  return entries
}

/** The rewritten text of one file, with the places rewritten and the places left for hand rewriting. */
export function rewrite(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const imports = source.statements.filter(ts.isImportDeclaration)
  const chipDeclaration = imports.find((statement) => statement.moduleSpecifier.text === '@mui/material/Chip' && statement.importClause?.name)
  const pillDeclaration = imports.find((statement) => /\/StatusPill$/u.test(statement.moduleSpecifier.text))
  if (!chipDeclaration && !pillDeclaration) return { text, rewritten: [], hand: [] }
  const chip = chipDeclaration?.importClause.name.text
  const mock = /^src\/(components\/mock\/|pages\/Mock)/u.test(file)
  const edits = []
  const rewritten = []
  const hand = []
  const names = new Set()
  const where = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  const rename = (node, name) => edits.push([node.getStart(), node.getEnd(), name])
  const remove = (item) => {
    let start = item.getFullStart()
    while (start > 0 && /\s/u.test(text[start - 1]) && text[start - 1] !== '\n') start -= 1
    edits.push([start, item.getEnd(), ''])
  }
  const append = (node, added) => {
    const end = opening(node).getEnd() - (ts.isJsxSelfClosingElement(node) ? 2 : 1)
    edits.push([end, end, /\s/u.test(text[end - 1]) ? `${added.trim()} ` : added])
  }
  const renameTag = (node, name) => {
    rename(opening(node).tagName, name)
    if (ts.isJsxElement(node)) rename(node.closingElement.tagName, name)
  }

  const rewriteChip = (node) => {
    const reasons = []
    const notes = []
    const variant = attribute(node, 'variant')
    const color = attribute(node, 'color')
    const count = color?.initializer?.getText() === '"primary"' && !variant && attribute(node, 'aria-label')
    for (const item of attributes(node)) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const name = item.name.getText()
      const value = item.initializer?.getText()
      if (count) {
        if (name === 'label') rename(item.name, 'count')
        else if (name === 'aria-label') rename(item.name, 'label')
        else if (name === 'size' && value === '"small"' || name === 'color') remove(item)
        else if (!['icon', 'key'].includes(name)) reasons.push(name)
        continue
      }
      if (name === 'size') {
        if (value === '"small"') remove(item)
        else reasons.push(`size=${value}`)
      } else if (name === 'variant') {
        if (value === '"outlined"') remove(item)
        else reasons.push(`variant=${value}`)
      } else if (name === 'color') {
        if (value in tones) {
          if (tones[value]) edits.push([item.getStart(), item.getEnd(), `tone="${tones[value]}"`])
          else remove(item)
        } else reasons.push(`color=${value}`)
      } else if (name === 'clickable') {
        if (attribute(node, 'onClick')) remove(item)
        else reasons.push('clickable without onClick')
      } else if (name === 'sx') {
        const entries = sxEntries(item.initializer)
        if (entries?.length === 1 && entries[0] === "maxWidth:'100%'") remove(item)
        else if (mock && entries?.every((entry) => mockSx.test(entry))) {
          remove(item)
          notes.push(`mock sx dropped: ${entries.join(', ')}`)
        } else reasons.push('sx')
      } else if (!['label', 'icon', 'key', 'aria-label', 'onClick', 'disabled'].includes(name)) reasons.push(name)
    }
    if (!count && !variant) append(node, ' filled')
    const target = count ? 'CountBadge' : 'Tag'
    names.add(target)
    renameTag(node, target)
    if (reasons.length) hand.push(`${where(node)}: ${target}: ${reasons.join(', ')}`)
    else rewritten.push(`${where(node)}: ${target}${notes.length ? ` (${notes.join('; ')})` : ''}`)
  }

  const rewritePill = (node) => {
    const reasons = []
    for (const item of attributes(node)) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const name = item.name.getText()
      const value = item.initializer?.getText()
      if (name === 'size') remove(item)
      else if (name === 'subtle') {
        if (value === undefined || value === '{true}') remove(item)
        else reasons.push(`subtle=${value}`)
      } else if (name === 'tone') {
        if (value === '"default"') remove(item)
        else if (value === '"secondary"') edits.push([item.initializer.getStart(), item.initializer.getEnd(), '"merged"'])
      } else if (!['label', 'icon', 'key'].includes(name)) reasons.push(name)
    }
    names.add('Tag')
    renameTag(node, 'Tag')
    if (reasons.length) hand.push(`${where(node)}: Tag (StatusPill): ${reasons.join(', ')}`)
    else rewritten.push(`${where(node)}: Tag (StatusPill)`)
  }

  const visit = (node) => {
    if (isElement(node)) {
      const tag = opening(node).tagName.getText()
      if (chip && tag === chip) rewriteChip(node)
      else if (pillDeclaration && tag === 'StatusPill') rewritePill(node)
    }
    if (ts.isTypeReferenceNode(node) && pillDeclaration && node.typeName.getText() === 'StatusTone') rename(node.typeName, 'TagTone')
    ts.forEachChild(node, visit)
  }
  visit(source)

  // One import of the src/ui components in place of the first replaced import.
  const replaced = [chipDeclaration, pillDeclaration].filter(Boolean).sort((a, b) => a.getStart() - b.getStart())
  const typeTone = pillDeclaration && /\bStatusTone\b/u.test(pillDeclaration.getText())
  const lines = []
  if (names.has('CountBadge')) lines.push(`import { CountBadge } from '${specifier(file, 'src/ui/CountBadge')}'`)
  const tagModule = specifier(file, 'src/ui/Tag')
  if (names.has('Tag')) lines.push(`import { Tag${typeTone ? ', type TagTone' : ''} } from '${tagModule}'`)
  else if (typeTone) lines.push(`import type { TagTone } from '${tagModule}'`)
  edits.push([replaced[0].getStart(), replaced[0].getEnd(), lines.join('\n')])
  for (const declaration of replaced.slice(1)) edits.push([declaration.getFullStart(), declaration.getEnd(), ''])

  edits.sort((a, b) => b[0] - a[0] || b[1] - a[1])
  let result = text
  for (const [start, end, replacement] of edits) result = result.slice(0, start) + replacement + result.slice(end)
  return { text: result, rewritten, hand }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dryRun = process.argv.includes('--dry-run')
  const all = { rewritten: [], hand: [] }
  for (const name of readdirSync(join(root, 'src'), { recursive: true })) {
    if (!/\.tsx?$/u.test(name) || name.startsWith(`ui${sep}`) || /\.test\.tsx?$/u.test(name) || /(StatusPill|LabelChip)\.tsx$/u.test(name)) continue
    const file = `src/${name.split(sep).join('/')}`
    const text = readFileSync(join(root, file), 'utf8')
    const result = rewrite(text, file)
    if (result.text !== text && !dryRun) writeFileSync(join(root, file), result.text)
    all.rewritten.push(...result.rewritten)
    all.hand.push(...result.hand)
  }
  console.log(`Rewritten (${all.rewritten.length}):\n${all.rewritten.map((line) => `  ${line}`).join('\n')}`)
  console.log(`For hand rewriting (${all.hand.length}):\n${all.hand.map((line) => `  ${line}`).join('\n')}`)
}
