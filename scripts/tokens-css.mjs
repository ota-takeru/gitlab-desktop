// Writes src/ui/tokens.css from src/tokens.ts (D6 of docs/base-ui-migration.md).
// With --check it writes nothing and fails when the file is out of date; src/tokens.test.ts checks the same.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { tokensCss } from '../src/tokens.ts'

const target = fileURLToPath(new URL('../src/ui/tokens.css', import.meta.url))
const css = tokensCss()
if (process.argv.includes('--check')) {
  const current = readFileSync(target, 'utf8')
  if (current !== css) {
    console.error('src/ui/tokens.css is out of date; run npm run tokens:css')
    process.exitCode = 1
  }
} else {
  writeFileSync(target, css)
  console.log('Wrote src/ui/tokens.css')
}
