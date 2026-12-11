// Codemod for s2-actions-calls (D4 step 1 of docs/base-ui-migration.md): rewrites MUI Button call sites to
// src/ui/Button and src/ui/ButtonLink (docs/base-ui-target-api.md, Button, ButtonLink and "Buttons").
//
// It rewrites:
// - variant and color to kind, danger and pressed: no variant or text is plain, outlined secondary, contained
//   primary, quiet quiet; color="inherit" is neutral, color="error" danger;
//   variant={c ? 'contained' : 'outlined'} is secondary with pressed={c}, color={c ? 'primary' : 'inherit'} is
//   neutral with pressed={c}, and color={c ? 'error' : 'primary'} is danger={c}. aria-pressed goes when it equals c;
// - size="small" is dropped, size="dense" is compact, size={c ? 'dense' : 'small'} is compact={c};
// - startIcon to icon;
// - a Button with href to ButtonLink;
// - an sx that only places the button (alignSelf, flexShrink: 0, ml: 'auto') to a className from
//   src/ui/place.module.css; in the dev-only mock screens, an sx that only shrinks the button is compact.
// The elements it cannot rewrite keep MUI's Button, imported as MuiButton, and are listed for hand rewriting.
//
// Usage: node scripts/migration/codemods/button.mjs [--dry-run]. It prints both lists.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const ts = createRequire(join(root, 'package.json'))('typescript')

const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
const opening = (node) => ts.isJsxElement(node) ? node.openingElement : node

const variantKinds = { '': 'plain', '"text"': 'plain', '"outlined"': 'secondary', '"contained"': 'primary', '"quiet"': 'quiet' }
const placements = { "alignSelf:'flex-start'": 'alignStart', "alignSelf:'flex-end'": 'alignEnd', 'flexShrink:0': 'noShrink', "ml:'auto'": 'pushEnd' }
const mockShrink = /^(fontSize:'caption\.fontSize'|minWidth:0|minHeight:\d+|px:[\d.]+|p:[\d.]+|textTransform:'none')$/u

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
  const declaration = source.statements.find((statement) => ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === '@mui/material/Button' && statement.importClause?.name)
  if (!declaration) return { text, rewritten: [], hand: [] }
  const local = declaration.importClause.name.text
  const mock = /^src\/(components\/mock\/|pages\/Mock)/u.test(file)
  const edits = []
  const rewritten = []
  const hand = []
  const used = new Set()
  let placeUsed = false
  const leadingSpace = (item) => {
    let start = item.getFullStart()
    while (start > 0 && /\s/u.test(text[start - 1]) && text[start - 1] !== '\n') start -= 1
    return start
  }
  const where = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`

  const visit = (node) => {
    if (isElement(node) && opening(node).tagName.getText() === local) {
      const open = opening(node)
      const reasons = []
      const props = new Map()
      for (const item of open.attributes.properties) {
        if (ts.isJsxSpreadAttribute(item)) reasons.push('spread')
        else props.set(item.name.getText(), item)
      }
      const value = (name) => props.get(name)?.initializer?.getText() ?? (props.has(name) ? 'true' : '')
      const condition = (name, a, b) => new RegExp(`^\\{(.+) \\? '${a}' : '${b}'\\}$`, 'su').exec(value(name))?.[1]

      // kind, danger and pressed
      let kind = variantKinds[value('variant')]
      let pressed
      let danger
      // A switch between contained and outlined is pressed when aria-pressed says so; else it only moves the emphasis.
      const filledWhen = condition('variant', 'contained', 'outlined')
      const outlinedWhen = condition('variant', 'outlined', 'contained')
      if (filledWhen && value('aria-pressed') === `{${filledWhen}}`) { kind = 'secondary'; pressed = filledWhen }
      else if (filledWhen) kind = `{${filledWhen} ? 'primary' : 'secondary'}`
      else if (outlinedWhen) kind = `{${outlinedWhen} ? 'secondary' : 'primary'}`
      if (!kind) reasons.push(`variant=${value('variant')}`)
      const color = value('color')
      const pressedColor = condition('color', 'primary', 'inherit')
      const dangerColor = condition('color', 'error', 'primary')
      if (color === '"inherit"' && ['plain', 'secondary'].includes(kind)) kind = 'neutral'
      else if (color === '"error"' && kind !== 'quiet') danger = 'true'
      else if (pressedColor && kind === 'plain' && !pressed) { kind = 'neutral'; pressed = pressedColor }
      else if (dangerColor && kind === 'primary') danger = dangerColor
      else if (color && color !== '"primary"') reasons.push(`color=${color}`)
      const ariaPressed = value('aria-pressed')
      if (ariaPressed && ariaPressed !== `{${pressed}}`) reasons.push('aria-pressed without a matching switch')

      // size
      const size = value('size')
      let compact
      const compactWhen = condition('size', 'dense', 'small')
      if (size === '"dense"') compact = 'true'
      else if (compactWhen) compact = compactWhen
      else if (size && size !== '"small"') reasons.push(`size=${size}`)

      // sx
      let className
      if (props.has('sx')) {
        const entries = sxEntries(props.get('sx').initializer)
        if (entries && entries.every((entry) => placements[entry]) && !props.has('className')) {
          className = entries.map((entry) => placements[entry])
        } else if (entries && mock && entries.every((entry) => mockShrink.test(entry))) {
          compact = 'true'
        } else reasons.push('sx')
      }
      for (const name of ['component', 'fullWidth']) if (props.has(name)) reasons.push(name)
      const link = props.has('href')
      if (link && kind === 'quiet') reasons.push('quiet link')

      if (reasons.length) {
        hand.push(`${where(node)}: ${reasons.join(', ')}`)
        used.add('MuiButton')
        edits.push([open.tagName.getStart(), open.tagName.getEnd(), 'MuiButton'])
        if (ts.isJsxElement(node)) edits.push([node.closingElement.tagName.getStart(), node.closingElement.tagName.getEnd(), 'MuiButton'])
      } else {
        const name = link ? 'ButtonLink' : 'Button'
        used.add(name)
        rewritten.push(where(node))
        edits.push([open.tagName.getStart(), open.tagName.getEnd(), name])
        if (ts.isJsxElement(node)) edits.push([node.closingElement.tagName.getStart(), node.closingElement.tagName.getEnd(), name])
        const added = []
        if (kind.startsWith('{')) added.push(`kind=${kind}`)
        else if (kind !== 'plain') added.push(`kind="${kind}"`)
        if (danger) added.push(danger === 'true' ? 'danger' : `danger={${danger}}`)
        if (pressed) added.push(`pressed={${pressed}}`)
        if (compact) added.push(compact === 'true' ? 'compact' : `compact={${compact}}`)
        if (className) {
          placeUsed = true
          added.push(className.length === 1 ? `className={place.${className[0]}}` : `className={\`${className.map((item) => `\${place.${item}}`).join(' ')}\`}`)
        }
        let first = true
        let placed = false
        for (const [key, item] of props) {
          if (['variant', 'color', 'size', 'sx', 'aria-pressed'].includes(key)) {
            // The first removed prop takes the added ones, so they sit where the look was said.
            if (first && added.length) edits.push([item.getStart(), item.getEnd(), added.join(' ')])
            else edits.push([leadingSpace(item), item.getEnd(), ''])
            if (added.length) placed = true
            first = false
          } else if (key === 'startIcon') edits.push([item.name.getStart(), item.name.getEnd(), 'icon'])
        }
        if (!placed && added.length) edits.push([open.tagName.getEnd(), open.tagName.getEnd(), ` ${added.join(' ')}`])
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  const imports = []
  if (used.has('MuiButton')) imports.push("import MuiButton from '@mui/material/Button'")
  const ui = ['Button', 'ButtonLink'].filter((name) => used.has(name))
  for (const name of ui) imports.push(`import { ${name} } from '${specifier(file, `src/ui/${name}`)}'`)
  if (placeUsed) imports.push(`import place from '${specifier(file, 'src/ui/place.module.css')}'`)
  edits.push([declaration.getStart(), declaration.getEnd(), imports.join('\n')])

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
