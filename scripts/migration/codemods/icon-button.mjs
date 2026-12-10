// Codemod for s2-actions-calls (D4 step 1 of docs/base-ui-migration.md): rewrites MUI IconButton call sites
// to src/ui/IconButton (docs/base-ui-target-api.md, IconButton).
//
// It rewrites:
// - the import of @mui/material/IconButton to src/ui/IconButton;
// - aria-label to label, aria-pressed to pressed;
// - color="primary" to tone="primary", and color={c ? 'primary' : 'default'} to tone={c ? 'primary' : undefined};
// - drops size="small", the default;
// - a Tooltip whose only prop is title and whose only child is the IconButton becomes the tooltip prop
//   (tooltip alone when the title is the label).
// It lists for hand rewriting every element with another size or color, sx, component, a spread, className,
// or no aria-label, and every Tooltip it left in place around an IconButton.
//
// Usage: node scripts/migration/codemods/icon-button.mjs [--dry-run]. It prints both lists.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const ts = createRequire(join(root, 'package.json'))('typescript')
const target = join(root, 'src/ui/IconButton')

const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
const opening = (node) => ts.isJsxElement(node) ? node.openingElement : node
const attributes = (node) => opening(node).attributes.properties
const attribute = (node, name) => attributes(node).find((item) => ts.isJsxAttribute(item) && item.name.getText() === name)
const meaningfulChildren = (node) => node.children.filter((child) => !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces))

function defaultImport(source, module) {
  return source.statements.find((statement) => ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === module && statement.importClause?.name)
}

/** The rewritten text of one file, with the places rewritten and the places left for hand rewriting. */
export function rewrite(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const declaration = defaultImport(source, '@mui/material/IconButton')
  if (!declaration) return { text, rewritten: [], hand: [] }
  const local = declaration.importClause.name.text
  const tooltipDeclaration = defaultImport(source, '@mui/material/Tooltip')
  const tooltipName = tooltipDeclaration?.importClause.name.text
  const edits = []
  const rewritten = []
  const hand = []
  const where = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  let unwrapped = 0
  let tooltipsSeen = 0

  const path = relative(dirname(join(root, file)), target).split(sep).join('/')
  const specifier = path.startsWith('.') ? path : `./${path}`
  edits.push([declaration.getStart(), declaration.getEnd(), `import { IconButton${local === 'IconButton' ? '' : ` as ${local}`} } from '${specifier}'`])

  const remove = (item) => {
    let start = item.getFullStart()
    while (start > 0 && /\s/u.test(text[start - 1]) && text[start - 1] !== '\n') start -= 1
    edits.push([start, item.getEnd(), ''])
  }

  const visit = (node) => {
    if (tooltipName && isElement(node) && opening(node).tagName.getText() === tooltipName) tooltipsSeen += 1
    if (isElement(node) && opening(node).tagName.getText() === local) {
      const reasons = []
      const label = attribute(node, 'aria-label')
      for (const item of attributes(node)) {
        if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
        const name = item.name.getText()
        const value = item.initializer?.getText()
        if (name === 'aria-label') edits.push([item.name.getStart(), item.name.getEnd(), 'label'])
        else if (name === 'aria-pressed') edits.push([item.name.getStart(), item.name.getEnd(), 'pressed'])
        else if (name === 'size') {
          if (value === '"small"') remove(item)
          else reasons.push(`size=${value}`)
        }
        else if (name === 'color') {
          const conditional = /^\{(.+) \? 'primary' : 'default'\}$/su.exec(value ?? '')
          if (value === '"primary"') edits.push([item.getStart(), item.getEnd(), 'tone="primary"'])
          else if (conditional) edits.push([item.getStart(), item.getEnd(), `tone={${conditional[1]} ? 'primary' : undefined}`])
          else reasons.push(`color=${value}`)
        } else if (['sx', 'component', 'className'].includes(name)) reasons.push(name)
      }
      if (!label) reasons.push('no aria-label')

      // A Tooltip with only a title around only this button becomes the tooltip prop.
      const parent = ts.isJsxElement(node.parent) ? node.parent : undefined
      if (parent && tooltipName && parent.openingElement.tagName.getText() === tooltipName) {
        const props = attributes(parent)
        const title = attribute(parent, 'title')
        const only = meaningfulChildren(parent).length === 1 && props.every((item) => ts.isJsxAttribute(item) && ['title', 'key'].includes(item.name.getText()))
        if (title && only) {
          const titleText = title.initializer.getText()
          const same = label && titleText === label.initializer.getText()
          const key = attribute(parent, 'key')
          const added = [key ? ` ${key.getText()}` : '', same ? ' tooltip' : ` tooltip=${titleText}`].join('')
          const end = opening(node).getEnd() - (ts.isJsxSelfClosingElement(node) ? 2 : 1)
          edits.push([end, end, added])
          edits.push([parent.getStart(), node.getStart(), ''])
          edits.push([node.getEnd(), parent.getEnd(), ''])
          unwrapped += 1
        } else hand.push(`${where(parent)}: Tooltip left around an IconButton (${only ? 'no title' : 'other props or children'})`)
      } else if (parent && ts.isJsxElement(parent.parent) && tooltipName && parent.parent.openingElement.tagName.getText() === tooltipName) {
        hand.push(`${where(parent.parent)}: Tooltip left around a wrapped IconButton`)
      }
      if (reasons.length) hand.push(`${where(node)}: ${reasons.join(', ')}`)
      else rewritten.push(where(node))
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  // The Tooltip import goes when every Tooltip of the file became a prop.
  if (tooltipDeclaration && unwrapped === tooltipsSeen && unwrapped > 0) edits.push([tooltipDeclaration.getFullStart(), tooltipDeclaration.getEnd(), ''])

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
