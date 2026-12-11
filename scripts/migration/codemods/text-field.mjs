// Codemod for s2-inputs-calls (D4 step 1 of docs/base-ui-migration.md): rewrites MUI TextField call sites to
// src/ui/Field, src/ui/Input and src/ui/TextArea (docs/base-ui-target-api.md, Field, Input and TextArea).
//
// It rewrites:
// - label, helperText and error to a Field around the control (label, description, error);
// - multiline to TextArea, and the others to Input;
// - fullWidth to fill, inputRef to ref; size="small" is dropped, size="dense" kept;
// - slotProps.htmlInput to attributes of the control, slotProps.input's startAdornment and endAdornment, each one
//   InputAdornment, to leading and trailing, and slotProps.inputLabel { shrink: true } of a date field is dropped,
//   because Input shrinks the label of a date field itself.
// The elements it cannot rewrite keep MUI's TextField and are listed for hand rewriting: those with select,
// sx, a spread, children or any other slotProps. Select, Autocomplete and InputBase are all rewritten by hand.
//
// Usage: node scripts/migration/codemods/text-field.mjs [--dry-run]. It prints both lists.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const ts = createRequire(join(root, 'package.json'))('typescript')

const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
const opening = (node) => ts.isJsxElement(node) ? node.openingElement : node
const kept = new Set(['autoComplete', 'autoFocus', 'disabled', 'maxRows', 'minRows', 'onChange', 'onKeyDown', 'placeholder', 'type', 'value'])

function specifier(file, target) {
  const path = relative(dirname(join(root, file)), join(root, target)).split(sep).join('/')
  return path.startsWith('.') ? path : `./${path}`
}

/** An object literal's entries as [name, initializer], or undefined when it is not a plain object literal. */
function entries(expression) {
  if (!expression || !ts.isObjectLiteralExpression(expression)) return undefined
  const result = []
  for (const property of expression.properties) {
    if (!ts.isPropertyAssignment(property)) return undefined
    const name = ts.isStringLiteral(property.name) ? property.name.text : property.name.getText()
    result.push([name, property.initializer])
  }
  return result
}

/** A JSX attribute for a value written as an expression. */
function attribute(name, expression) {
  if (ts.isStringLiteral(expression) && !/["{}]/u.test(expression.text)) return `${name}="${expression.text}"`
  if (expression.kind === ts.SyntaxKind.TrueKeyword) return name
  return `${name}={${expression.getText()}}`
}

/** The children of `<InputAdornment position="…">` as one JSX expression, or undefined when it is not one. */
function adornment(expression, position) {
  let node = expression
  while (ts.isParenthesizedExpression(node)) node = node.expression
  if (!ts.isJsxElement(node) || node.openingElement.tagName.getText() !== 'InputAdornment') return undefined
  const props = node.openingElement.attributes.properties
  if (props.length !== 1 || props[0].name?.getText() !== 'position' || props[0].initializer?.getText() !== `"${position}"`) return undefined
  const children = node.children.filter((child) => !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces))
  if (children.length === 1 && !ts.isJsxText(children[0])) return ts.isJsxExpression(children[0]) ? children[0].expression.getText() : children[0].getText()
  return `<>${children.map((child) => child.getText()).join('')}</>`
}

/** The rewritten text of one file, with the places rewritten and the places left for hand rewriting. */
export function rewrite(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const declarationOf = (module) => source.statements.find((statement) => ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === module && statement.importClause?.name)
  const declaration = declarationOf('@mui/material/TextField')
  if (!declaration) return { text, rewritten: [], hand: [] }
  const local = declaration.importClause.name.text
  const adornmentDeclaration = declarationOf('@mui/material/InputAdornment')
  const edits = []
  const rewritten = []
  const hand = []
  const used = new Set()
  let handLeft = false
  let adornmentsTaken = 0
  const where = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`

  const visit = (node) => {
    if (isElement(node) && opening(node).tagName.getText() === local) {
      const open = opening(node)
      const reasons = []
      const field = []
      const control = []
      let multiline = false
      let date = false
      let shrinkLabel = false
      let taken = 0
      for (const item of open.attributes.properties) {
        if (ts.isJsxSpreadAttribute(item)) { reasons.push('spread'); continue }
        const name = item.name.getText()
        const expression = item.initializer && ts.isJsxExpression(item.initializer) ? item.initializer.expression : item.initializer
        const text = item.getText()
        if (name === 'label') field.push(text)
        else if (name === 'helperText') field.push(`description=${item.initializer.getText()}`)
        else if (name === 'error') field.push(text)
        else if (name === 'multiline') multiline = true
        else if (name === 'fullWidth') control.push('fill')
        else if (name === 'inputRef') control.push(`ref=${item.initializer.getText()}`)
        else if (name === 'size') { if (item.initializer.getText() === '"dense"') control.push(text); else if (item.initializer.getText() !== '"small"') reasons.push(text) }
        else if (name === 'slotProps') {
          const slots = entries(expression)
          if (!slots) { reasons.push('slotProps'); continue }
          for (const [slot, value] of slots) {
            const props = entries(value)
            if (slot === 'htmlInput' && props) for (const [key, initializer] of props) control.push(attribute(key, initializer))
            else if (slot === 'input' && props) {
              for (const [key, initializer] of props) {
                const position = key === 'startAdornment' ? 'start' : key === 'endAdornment' ? 'end' : undefined
                const children = position && adornment(initializer, position)
                if (children) { control.push(`${position === 'start' ? 'leading' : 'trailing'}={${children}}`); taken += 1 }
                else reasons.push(`slotProps.input.${key}`)
              }
            } else if (slot === 'inputLabel' && value.getText().replace(/\s+/gu, '') === '{shrink:true}') shrinkLabel = true
            else reasons.push(`slotProps.${slot}`)
          }
        } else if (kept.has(name)) {
          if (name === 'type' && item.initializer.getText() === '"date"') date = true
          control.push(text)
        } else reasons.push(name)
      }
      if (shrinkLabel && !date) reasons.push('slotProps.inputLabel without type="date"')
      if (ts.isJsxElement(node)) reasons.push('children')
      if (control.filter((item) => item.startsWith('ref=')).length > 1) reasons.push('two refs')

      if (reasons.length) {
        hand.push(`${where(node)}: ${reasons.join(', ')}`)
        handLeft = true
      } else {
        const name = multiline ? 'TextArea' : 'Input'
        used.add(name)
        adornmentsTaken += taken
        rewritten.push(where(node))
        const element = `<${name} ${control.join(' ')} />`
        if (field.length) used.add('Field')
        edits.push([node.getStart(), node.getEnd(), field.length ? `<Field ${field.join(' ')}>${element}</Field>` : element])
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  const imports = []
  if (handLeft) imports.push(declaration.getText())
  for (const name of ['Field', 'Input', 'TextArea'].filter((item) => used.has(item))) imports.push(`import { ${name} } from '${specifier(file, `src/ui/${name}`)}'`)
  edits.push([declaration.getStart(), declaration.getEnd(), imports.join('\n')])
  if (adornmentDeclaration) {
    const adornmentLocal = adornmentDeclaration.importClause.name.text
    const all = text.match(new RegExp(`<${adornmentLocal}\\b`, 'gu'))?.length ?? 0
    if (all === adornmentsTaken) edits.push([adornmentDeclaration.getStart(), adornmentDeclaration.getEnd() + (text[adornmentDeclaration.getEnd()] === '\n' ? 1 : 0), ''])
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
