// Writes src/ui/tokens.css from src/tokens.ts (docs/ui-design.md, "Where to make a visual change").
// With --check it writes nothing and fails when the file is out of date; src/tokens.test.ts checks the same.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { themeColors, tokensCss } from '../src/tokens.ts'

const target = fileURLToPath(new URL('../src/ui/tokens.css', import.meta.url))
const css = tokensCss()
const boot = readFileSync(new URL('../public/boot.css', import.meta.url), 'utf8')
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const canvases = [...boot.matchAll(/html\s*\{\s*background:\s*([^;]+);/gu)]
for (const [index, mode] of ['light', 'dark'].entries()) {
  const meta = html.split('\n').find((line) => line.includes('name="theme-color"') && line.includes('prefers-color-scheme: ' + mode))
  if (canvases[index]?.[1] !== themeColors[mode] || !meta?.includes('content="' + themeColors[mode] + '"')) {
    throw Error('Update the ' + mode + ' canvas in public/boot.css and index.html to match src/tokens.ts')
  }
}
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
