// Codemod for s2-navigation-calls (D4 step 1 of docs/base-ui-migration.md): rewrites MUI Tabs, Tab and
// Breadcrumbs call sites to src/ui/Tabs and src/ui/Breadcrumbs (docs/base-ui-target-api.md).
//
// It rewrites:
// - the imports of @mui/material/Tabs and @mui/material/Tab to one import of src/ui/Tabs, and the import of
//   @mui/material/Breadcrumbs to src/ui/Breadcrumbs;
// - aria-label on Tabs and Breadcrumbs to label;
// - Tabs' onChange={(_, value) => …} to onValueChange={(value) => …};
// - variant="scrollable" to overflow="scroll", dropping scrollButtons; variant="fullWidth" to fill;
// - selectionFollowsFocus to activateOnFocus;
// - drops iconPosition="start" on Tab, the only position.
// It lists for hand rewriting every element with sx, className, component, a spread, another variant or
// iconPosition, an onChange it cannot read, and a value that can be false.
//
// Usage: node scripts/migration/codemods/navigation.mjs [--dry-run]. It prints both lists.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const ts = createRequire(join(root, 'package.json'))('typescript')

const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
const opening = (node) => ts.isJsxElement(node) ? node.openingElement : node
const attributes = (node) => opening(node).attributes.properties

function defaultImport(source, module) {
  return source.statements.find((statement) => ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === module && statement.importClause?.name)
}

function specifier(file, module) {
  const path = relative(dirname(join(root, file)), join(root, module)).split(sep).join('/')
  return path.startsWith('.') ? path : `./${path}`
}

/** The rewritten text of one file, with the places rewritten and the places left for hand rewriting. */
export function rewrite(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const tabsDeclaration = defaultImport(source, '@mui/material/Tabs')
  const tabDeclaration = defaultImport(source, '@mui/material/Tab')
  const breadcrumbsDeclaration = defaultImport(source, '@mui/material/Breadcrumbs')
  if (!tabsDeclaration && !tabDeclaration && !breadcrumbsDeclaration) return { text, rewritten: [], hand: [] }
  const tabs = tabsDeclaration?.importClause.name.text
  const tab = tabDeclaration?.importClause.name.text
  const breadcrumbs = breadcrumbsDeclaration?.importClause.name.text
  const edits = []
  const rewritten = []
  const hand = []
  const where = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  const named = (name, local) => name === local ? name : `${name} as ${local}`

  // The Tabs import becomes the one import of src/ui/Tabs; the Tab import goes.
  const tabsNames = [tab && named('Tab', tab), tabs && named('Tabs', tabs)].filter(Boolean).join(', ')
  const [first, second] = [tabDeclaration, tabsDeclaration].filter(Boolean).sort((a, b) => a.getStart() - b.getStart())
  if (first) edits.push([first.getStart(), first.getEnd(), `import { ${tabsNames} } from '${specifier(file, 'src/ui/Tabs')}'`])
  if (second) edits.push([second.getFullStart(), second.getEnd(), ''])
  if (breadcrumbsDeclaration) edits.push([breadcrumbsDeclaration.getStart(), breadcrumbsDeclaration.getEnd(), `import { ${named('Breadcrumbs', breadcrumbs)} } from '${specifier(file, 'src/ui/Breadcrumbs')}'`])

  const remove = (item) => {
    let start = item.getFullStart()
    while (start > 0 && /\s/u.test(text[start - 1]) && text[start - 1] !== '\n') start -= 1
    edits.push([start, item.getEnd(), ''])
  }

  const visitTabs = (node, reasons) => {
    const items = attributes(node)
    const variant = items.find((item) => ts.isJsxAttribute(item) && item.name.getText() === 'variant')?.initializer?.getText()
    for (const item of items) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const name = item.name.getText()
      const value = item.initializer
      if (name === 'aria-label') edits.push([item.name.getStart(), item.name.getEnd(), 'label'])
      else if (name === 'onChange') {
        const handler = value && ts.isJsxExpression(value) ? value.expression : undefined
        if (handler && ts.isArrowFunction(handler) && handler.parameters.length === 2) {
          edits.push([item.name.getStart(), item.name.getEnd(), 'onValueChange'])
          edits.push([handler.parameters[0].getStart(), handler.parameters[1].getStart(), ''])
        } else reasons.push('onChange')
      } else if (name === 'variant') {
        if (variant === '"scrollable"') edits.push([item.getStart(), item.getEnd(), 'overflow="scroll"'])
        else if (variant === '"fullWidth"') edits.push([item.getStart(), item.getEnd(), 'fill'])
        else reasons.push(`variant=${variant}`)
      } else if (name === 'scrollButtons') {
        if (variant === '"scrollable"') remove(item)
        else reasons.push('scrollButtons')
      } else if (name === 'selectionFollowsFocus') edits.push([item.name.getStart(), item.name.getEnd(), 'activateOnFocus'])
      else if (name === 'value' && /\bfalse\b/u.test(value?.getText() ?? '')) reasons.push('value can be false')
      else if (['sx', 'className', 'component'].includes(name)) reasons.push(name)
    }
  }

  const visitTab = (node, reasons) => {
    for (const item of attributes(node)) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const name = item.name.getText()
      if (name === 'iconPosition') {
        if (item.initializer?.getText() === '"start"') remove(item)
        else reasons.push(`iconPosition=${item.initializer?.getText()}`)
      } else if (['sx', 'className', 'component', 'wrapped'].includes(name)) reasons.push(name)
    }
  }

  const visitBreadcrumbs = (node, reasons) => {
    for (const item of attributes(node)) {
      if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
      const name = item.name.getText()
      if (name === 'aria-label') edits.push([item.name.getStart(), item.name.getEnd(), 'label'])
      else if (['sx', 'className', 'component', 'separator', 'slots', 'slotProps'].includes(name)) reasons.push(name)
    }
  }

  const visit = (node) => {
    if (isElement(node)) {
      const tag = opening(node).tagName.getText()
      const kind = tag === tabs ? visitTabs : tag === tab ? visitTab : tag === breadcrumbs ? visitBreadcrumbs : undefined
      if (kind) {
        const reasons = []
        kind(node, reasons)
        if (reasons.length) hand.push(`${where(node)}: ${tag}: ${reasons.join(', ')}`)
        else rewritten.push(`${where(node)}: ${tag}`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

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
