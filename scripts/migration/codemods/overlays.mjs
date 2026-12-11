// Codemod for s2-overlays-calls (D4 step 1 of docs/base-ui-migration.md): rewrites MUI Tooltip and Dialog call sites
// to src/ui/Tooltip and src/ui/Dialog (docs/base-ui-target-api.md, Tooltip and Dialog), and lists the other overlays.
//
// It rewrites:
// - the imports of @mui/material/Tooltip, Dialog, DialogTitle, DialogContent and DialogActions to src/ui;
// - Tooltip: title to content, placement to side and align, enterDelay={600} to delay="slow", describeChild to describes;
// - Dialog: onClose to onOpenChange, and onClose={c ? undefined : f} to dismissible={!c} with onOpenChange={f};
//   fullWidth with maxWidth="sm" goes, as it is the default, fullWidth with maxWidth="xs" becomes size="xs", and a
//   Dialog without fullWidth becomes size="fit"; aria-labelledby goes when it names the Dialog's own DialogTitle;
// - DialogTitle loses the id that aria-labelledby named; DialogContent becomes DialogBody.
// It lists for hand rewriting every Tooltip or Dialog part with another prop or a spread, every DialogContentText,
// and every Popover, Popper, Menu, MenuList and MenuItem with onClick, which take the trigger and popup composition.
// MenuItem with value is an option of a select, which s2-inputs-calls rewrites, so it is neither rewritten nor listed.
//
// Usage: node scripts/migration/codemods/overlays.mjs [--dry-run]. It prints both lists.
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

const DIALOG_PARTS = { Dialog: 'Dialog', DialogActions: 'DialogActions', DialogContent: 'DialogBody', DialogTitle: 'DialogTitle' }
const COMPOSED = ['Popover', 'Popper', 'Menu', 'MenuList']

function defaultImports(source) {
  const found = new Map()
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause?.name) continue
    const match = /^@mui\/material\/(\w+)$/u.exec(statement.moduleSpecifier.text)
    if (match) found.set(match[1], { declaration: statement, local: statement.importClause.name.text })
  }
  return found
}

/** The rewritten text of one file, with the places rewritten and the places left for hand rewriting. */
export function rewrite(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const imports = defaultImports(source)
  const edits = []
  const rewritten = []
  const hand = []
  const where = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  const specifier = (name) => {
    const path = relative(dirname(join(root, file)), join(root, 'src/ui', name)).split(sep).join('/')
    return path.startsWith('.') ? path : `./${path}`
  }
  const remove = (item) => {
    let start = item.getFullStart()
    while (start > 0 && /\s/u.test(text[start - 1]) && text[start - 1] !== '\n') start -= 1
    edits.push([start, item.getEnd(), ''])
  }
  const rename = (item, name) => edits.push([item.name.getStart(), item.name.getEnd(), name])
  const replace = (item, replacement) => edits.push([item.getStart(), item.getEnd(), replacement])
  const byLocal = new Map([...imports].map(([name, { local }]) => [local, name]))

  // Imports: Tooltip and the Dialog parts move to src/ui, the Dialog parts into one import.
  const tooltip = imports.get('Tooltip')
  if (tooltip && !tooltip.declaration.importClause.namedBindings) {
    replace(tooltip.declaration, `import { Tooltip${tooltip.local === 'Tooltip' ? '' : ` as ${tooltip.local}`} } from '${specifier('Tooltip')}'`)
  } else if (tooltip) hand.push(`${where(tooltip.declaration)}: Tooltip import with named bindings`)
  const parts = Object.keys(DIALOG_PARTS).filter((name) => imports.has(name))
  parts.forEach((name, index) => {
    const { declaration } = imports.get(name)
    if (index > 0) { edits.push([declaration.getFullStart(), declaration.getEnd(), '']); return }
    const names = parts.map((part) => {
      const target = DIALOG_PARTS[part]
      const partLocal = imports.get(part).local
      return partLocal === part ? target : `${target} as ${partLocal}`
    }).sort((a, b) => a.localeCompare(b))
    replace(declaration, `import { ${names.join(', ')} } from '${specifier('Dialog')}'`)
  })

  const visitTooltip = (node) => {
    const reasons = []
    for (const item of attributes(node)) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const name = item.name.getText()
      const value = item.initializer?.getText()
      const placement = value && /^"(top|bottom|left|right)(?:-(start|end))?"$/u.exec(value)
      if (name === 'title') rename(item, 'content')
      else if (name === 'describeChild' && item.initializer === undefined) rename(item, 'describes')
      else if (name === 'enterDelay' && value === '{600}') replace(item, 'delay="slow"')
      else if (name === 'placement' && placement) replace(item, `side="${placement[1]}"${placement[2] ? ` align="${placement[2]}"` : ''}`)
      else if (name !== 'key') reasons.push(value === undefined ? name : `${name}=${value}`)
    }
    if (reasons.length) hand.push(`${where(node)}: Tooltip ${reasons.join(', ')}`)
    else rewritten.push(where(node))
  }

  // The DialogTitle ids that a Dialog's aria-labelledby names, to drop both.
  const titleIds = new Set()
  const visitDialog = (node) => {
    const reasons = []
    const fullWidth = attribute(node, 'fullWidth')
    const maxWidth = attribute(node, 'maxWidth')?.initializer?.getText()
    const labelledBy = attribute(node, 'aria-labelledby')
    if (labelledBy) {
      const id = labelledBy.initializer?.getText()
      const ownTitle = []
      const findTitle = (child) => {
        if (isElement(child) && byLocal.get(opening(child).tagName.getText()) === 'DialogTitle' && attribute(child, 'id')?.initializer?.getText() === id) ownTitle.push(child)
        ts.forEachChild(child, findTitle)
      }
      findTitle(node)
      if (ownTitle.length === 1) { titleIds.add(ownTitle[0]); remove(labelledBy) }
      else reasons.push('aria-labelledby names no DialogTitle of its own (kept)')
    }
    if (fullWidth && fullWidth.initializer === undefined && (maxWidth === '"sm"' || maxWidth === '"xs"')) {
      remove(fullWidth)
      if (maxWidth === '"sm"') remove(attribute(node, 'maxWidth'))
      else replace(attribute(node, 'maxWidth'), 'size="xs"')
    } else if (!fullWidth && maxWidth === undefined) {
      const end = opening(node).tagName.getEnd()
      edits.push([end, end, ' size="fit"'])
    } else reasons.push(`fullWidth and maxWidth=${maxWidth}`)
    for (const item of attributes(node)) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const name = item.name.getText()
      const value = item.initializer?.getText()
      if (['fullWidth', 'maxWidth', 'aria-labelledby', 'open', 'key'].includes(name)) continue
      if (name === 'onClose') {
        const conditional = /^\{(.+?) \? undefined : (.+)\}$/su.exec(value ?? '')
        if (conditional) replace(item, `dismissible={!${/^[\w.]+$/u.test(conditional[1]) ? conditional[1] : `(${conditional[1]})`}} onOpenChange={${conditional[2]}}`)
        else rename(item, 'onOpenChange')
      } else reasons.push(name)
    }
    if (reasons.length) hand.push(`${where(node)}: Dialog ${reasons.join(', ')}`)
    else rewritten.push(where(node))
  }

  const visitPart = (node, name) => {
    const reasons = []
    if (name === 'DialogContent') {
      const tag = opening(node).tagName
      edits.push([tag.getStart(), tag.getEnd(), 'DialogBody'])
      if (ts.isJsxElement(node)) edits.push([node.closingElement.tagName.getStart(), node.closingElement.tagName.getEnd(), 'DialogBody'])
    }
    for (const item of attributes(node)) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const prop = item.name.getText()
      if (name === 'DialogTitle' && prop === 'id' && titleIds.has(node)) remove(item)
      else if (!(name === 'DialogContent' && prop === 'dividers') && prop !== 'key') reasons.push(prop)
    }
    if (reasons.length) hand.push(`${where(node)}: ${name} ${reasons.join(', ')}`)
    else rewritten.push(where(node))
  }

  const visit = (node) => {
    if (isElement(node)) {
      const name = byLocal.get(opening(node).tagName.getText())
      if (name === 'Tooltip') visitTooltip(node)
      else if (name === 'Dialog') visitDialog(node)
      else if (name === 'DialogTitle' || name === 'DialogContent' || name === 'DialogActions') visitPart(node, name)
      else if (name === 'DialogContentText') hand.push(`${where(node)}: DialogContentText`)
      else if (COMPOSED.includes(name)) hand.push(`${where(node)}: ${name}`)
      else if (name === 'MenuItem' && !attribute(node, 'value')) hand.push(`${where(node)}: MenuItem`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  if (edits.length === 0) return { text, rewritten, hand }
  edits.sort((a, b) => b[0] - a[0] || b[1] - a[1])
  let result = text
  for (const [start, end, replacement] of edits) result = result.slice(0, start) + replacement + result.slice(end)
  return { text: result, rewritten, hand }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dryRun = process.argv.includes('--dry-run')
  const all = { rewritten: [], hand: [] }
  for (const name of readdirSync(join(root, 'src'), { recursive: true })) {
    if (!/\.tsx$/u.test(name) || name.startsWith(`ui${sep}`)) continue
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
