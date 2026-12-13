import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cssViolations } from './design-guard-css.mjs'

const projectRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const sourceRoot = join(projectRoot, 'src')
const colorPattern = /#[0-9a-f]{3,8}\b|\brgba?\s*\(/giu
const networkPattern = /\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/gu
// Development-only screens, loaded only in development builds; MockMarkdown is also used by the client.
const typographyExempt = (path) => /\.test\.tsx?$/u.test(path) || path.startsWith(join('src', 'pages')) || (path.startsWith(join('src', 'components', 'mock')) && !path.endsWith('MockMarkdown.tsx'))
// Interface text lives in src/i18n/messages; Japanese left in code is text that skipped translation.
// Development screens and fixtures stay Japanese. Comments are removed first; strings are matched
// alongside them so a // inside a string does not start a comment.
const textExempt = (path) => typographyExempt(path) || path.startsWith(join('src', 'mock')) || path.startsWith(join('src', 'i18n'))
const commentOrStringPattern = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/gu
const japanesePattern = /[\u3000-\u30ff\u3400-\u9fff\uff01-\uff60]+/gu
const withoutComments = (source) => source.replace(commentOrStringPattern, (token) => token.startsWith('//') || token.startsWith('/*') ? token.replace(/[^\n]/gu, ' ') : token)
const tokenFiles = new Set([join('src', 'tokens.ts'), join('src', 'tokens.test.ts'), join('src', 'ui', 'tokens.css')])
const violations = []
const lineOf = (source, index) => source.slice(0, index).split('\n').length

function visit(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) {
      visit(path)
      continue
    }
    if (!/\.(?:ts|tsx|css)$/.test(entry)) continue

    const source = readFileSync(path, 'utf8')
    const relativePath = relative(projectRoot, path)
    // The tokens define the literal colours and type sizes, their tests check them, and
    // src/ui/tokens.css is generated from the tokens (npm run tokens:css).
    if (!tokenFiles.has(relativePath)) {
      for (const match of source.matchAll(colorPattern)) {
        violations.push(`${relativePath}:${lineOf(source, match.index)}: raw color ${match[0]}`)
      }
      if (entry.endsWith('.css')) {
        // The development screens' own CSS Modules keep their type. Outside src/ui, type comes from the text roles.
        violations.push(...cssViolations(source, relativePath, { typography: !typographyExempt(relativePath), roles: !relativePath.startsWith(join('src', 'ui')) }))
      }
    }
    if (/\.tsx?$/u.test(entry) && !typographyExempt(relativePath) && !relativePath.startsWith(join('src', 'ui'))) {
      for (const match of withoutComments(source).matchAll(/--text-[a-z0-9-]+/gu)) {
        violations.push(`${relativePath}:${lineOf(source, match.index)}: ${match[0]}; the --text-* properties are the type of the text roles, so use a role of src/ui/Text.tsx`)
      }
    }
    if (/\.tsx?$/u.test(entry) && !textExempt(relativePath)) {
      const code = withoutComments(source)
      for (const match of code.matchAll(japanesePattern)) {
        violations.push(`${relativePath}:${lineOf(code, match.index)}: untranslated text ${match[0]}; add it to src/i18n/messages and use t() or translate()`)
      }
    }
    for (const match of source.matchAll(networkPattern)) {
      violations.push(`${relativePath}: direct network access ${match[0]}`)
    }
  }
}

visit(sourceRoot)

// Tauri hashes inline <style>/<script> of index.html into the CSP; a hash disables 'unsafe-inline',
// which blocks the styles that Mermaid and KaTeX write at run time.
const indexHtml = readFileSync(join(projectRoot, 'index.html'), 'utf8')
for (const match of indexHtml.matchAll(/<style\b|<script\b(?![^>]*\bsrc=)/giu)) {
  violations.push(`index.html:${lineOf(indexHtml, match.index)}: inline ${match[0]}; load it from a file instead`)
}

if (violations.length > 0) {
  console.error('Design guard failed:')
  for (const violation of violations) console.error(`- ${violation}`)
  process.exitCode = 1
} else {
  console.log('Design guard passed: colors and type sizes stay in src/tokens.ts, text outside src/ui takes its type from the text roles, line boxes and rows stay on the 4px grid, edges, row alignment and icon sizes come from the shared rules, interface text is in the message files, and no direct network calls are present.')
}
