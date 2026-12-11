// Codemod for s2-feedback-calls (D4 step 1 of docs/base-ui-migration.md): rewrites MUI Alert and
// CircularProgress call sites to src/ui/Alert and src/ui/Spinner (docs/base-ui-target-api.md, Alert and Spinner).
//
// It rewrites:
// - Alert: severity to tone, role="status" to live="polite", drops role="alert" (the default);
//   an sx that only places the alert (margins of 8 or 12 px, flex: 1, flexShrink: 0) to a className from
//   src/ui/alertPlace.module.css or src/ui/place.module.css, and borderRadius: 0 in such an sx to banner;
// - CircularProgress: to Spinner, dropping size={20} (the default).
// The elements it cannot rewrite keep MUI's component, imported as MuiAlert or MuiCircularProgress, and are
// listed for hand rewriting. It also lists every import of @mui/material/Snackbar: the one Snackbar, in
// src/components/Feedback.tsx, becomes ToastViewport by hand.
//
// Usage: node scripts/migration/codemods/feedback.mjs [--dry-run]. It prints both lists.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const ts = createRequire(join(root, 'package.json'))('typescript')

const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
const opening = (node) => ts.isJsxElement(node) ? node.openingElement : node

const placements = { 'm:1': ['alertPlace', 'margin8'], 'm:1.5': ['alertPlace', 'margin12'], 'mt:1': ['alertPlace', 'marginTop8'], 'flex:1': ['alertPlace', 'grow'], 'flexShrink:0': ['place', 'noShrink'] }
/** The props each component keeps as they are; any other prop sends the element to hand rewriting. */
const kept = {
  Alert: new Set(['action', 'onClose', 'icon', 'onClick', 'id', 'key', 'children']),
  CircularProgress: new Set(['id', 'key']),
}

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

function defaultImport(source, module) {
  return source.statements.find((statement) => ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === module && statement.importClause?.name)
}

/** The rewritten text of one file, with the places rewritten and the places left for hand rewriting. */
export function rewrite(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const where = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  const rewritten = []
  const hand = []
  const snackbar = defaultImport(source, '@mui/material/Snackbar')
  if (snackbar) hand.push(`${where(snackbar)}: Snackbar`)
  const components = [['Alert', 'src/ui/Alert'], ['CircularProgress', 'src/ui/Spinner']]
    .map(([mui, target]) => ({ mui, target, ui: target.split('/').pop(), declaration: defaultImport(source, `@mui/material/${mui}`) }))
    .filter((component) => component.declaration)
  if (!components.length) return { text, rewritten, hand }

  const edits = []
  // The CSS modules of the placements: the name each is imported as, and whether this file uses it.
  const modules = Object.fromEntries(['alertPlace', 'place'].map((name) => {
    const existing = source.statements.find((statement) => ts.isImportDeclaration(statement) && statement.moduleSpecifier.text.endsWith(`/ui/${name}.module.css`) && statement.importClause?.name)
    return [name, { existing, local: existing?.importClause.name.text ?? name, used: false }]
  }))
  const placeClass = (entry) => {
    const [module, name] = placements[entry]
    modules[module].used = true
    return `${modules[module].local}.${name}`
  }
  const leadingSpace = (item) => {
    let start = item.getFullStart()
    while (start > 0 && /\s/u.test(text[start - 1]) && text[start - 1] !== '\n') start -= 1
    return start
  }
  const rename = (node, name) => {
    edits.push([opening(node).tagName.getStart(), opening(node).tagName.getEnd(), name])
    if (ts.isJsxElement(node)) edits.push([node.closingElement.tagName.getStart(), node.closingElement.tagName.getEnd(), name])
  }

  for (const component of components) {
    const local = component.declaration.importClause.name.text
    let handUsed = false
    let uiUsed = false
    const visit = (node) => {
      if (isElement(node) && opening(node).tagName.getText() === local) {
        const open = opening(node)
        const reasons = []
        const removed = []
        const added = []
        for (const item of open.attributes.properties) {
          if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
          const name = item.name.getText()
          const value = item.initializer?.getText()
          if (name.startsWith('data-') || name.startsWith('aria-') || kept[component.mui].has(name)) continue
          if (component.mui === 'Alert' && name === 'severity') edits.push([item.name.getStart(), item.name.getEnd(), 'tone'])
          else if (component.mui === 'Alert' && name === 'role' && value === '"status"') edits.push([item.getStart(), item.getEnd(), 'live="polite"'])
          else if (component.mui === 'Alert' && name === 'role' && value === '"alert"') removed.push(item)
          else if (component.mui === 'CircularProgress' && name === 'size' && value === '{20}') removed.push(item)
          else if (component.mui === 'CircularProgress' && name === 'size' && value === '{16}') continue
          else if (component.mui === 'Alert' && name === 'sx') {
            const entries = sxEntries(item.initializer)
            const places = entries?.filter((entry) => entry !== 'borderRadius:0')
            if (entries && places.every((entry) => placements[entry]) && !open.attributes.properties.some((other) => ts.isJsxAttribute(other) && other.name.getText() === 'className')) {
              removed.push(item)
              if (entries.includes('borderRadius:0')) added.push('banner')
              if (places.length) added.push(places.length === 1 ? `className={${placeClass(places[0])}}` : `className={\`${places.map((entry) => `\${${placeClass(entry)}}`).join(' ')}\`}`)
            } else reasons.push('sx')
          } else reasons.push(value === undefined ? name : `${name}=${value.replace(/\s+/gu, ' ').slice(0, 40)}`)
        }
        if (reasons.length) {
          hand.push(`${where(node)}: ${local} ${reasons.join(', ')}`)
          handUsed = true
          rename(node, `Mui${component.mui}`)
          // Undo the prop edits of this element: it is rewritten by hand as a whole.
          const start = open.getStart()
          for (let index = edits.length - 1; index >= 0; index -= 1) {
            if (edits[index][0] > start && edits[index][1] <= open.getEnd() && edits[index][2] !== `Mui${component.mui}`) edits.splice(index, 1)
          }
        } else {
          uiUsed = true
          rewritten.push(where(node))
          rename(node, component.ui)
          // The first removed prop takes the added ones, so they sit where the look was said.
          removed.forEach((item, index) => {
            if (index === 0 && added.length) edits.push([item.getStart(), item.getEnd(), added.join(' ')])
            else edits.push([leadingSpace(item), item.getEnd(), ''])
          })
          if (!removed.length && added.length) edits.push([open.tagName.getEnd(), open.tagName.getEnd(), ` ${added.join(' ')}`])
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
    const imports = []
    if (handUsed) imports.push(`import Mui${component.mui} from '@mui/material/${component.mui}'`)
    if (uiUsed) imports.push(`import { ${component.ui} } from '${specifier(file, component.target)}'`)
    if (component === components.at(-1)) {
      for (const [name, module] of Object.entries(modules)) if (module.used && !module.existing) imports.push(`import ${name} from '${specifier(file, `src/ui/${name}.module.css`)}'`)
    }
    edits.push([component.declaration.getStart(), component.declaration.getEnd(), imports.join('\n')])
  }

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
