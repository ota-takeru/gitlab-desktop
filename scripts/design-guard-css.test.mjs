import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cssViolations } from './design-guard-css.mjs'

const check = (css, options) => cssViolations(css, 'x.module.css', options)
const one = (css, pattern) => {
  const found = check(css)
  assert.equal(found.length, 1, found.join('\n'))
  assert.match(found[0], pattern)
}

test('rejects off-grid vertical lengths, line heights and heights', () => {
  one('.a { align-items: center; display: flex; padding: 6px 8px; }', /x\.module\.css:1: padding 6px 8px; vertical/)
  one('.a {\n  margin-top: 1.5rem;\n}', /:2: margin-top 1\.5rem/)
  one('.a { gap: 10px; }', /gap 10px/)
  one('.a { line-height: 1.45; }', /line-height 1\.45/)
  one('.a { height: 30px; }', /height 30px/)
  assert.deepEqual(check('.a { line-height: 20px; height: 32px; min-height: 12px; padding: 4px 0; gap: 4px 2px; }'), [])
})

test('allows 2px padding in a centred row, padding inside a fixed height, and padding that completes a line box', () => {
  assert.deepEqual(check('.a { align-items: center; display: flex; padding: 2px 0; }'), [])
  one('.a { align-items: center; display: flex; flex-wrap: wrap; padding: 2px 0; }', /padding 2px 0/)
  assert.deepEqual(check('.a { height: 32px; padding: 7px; width: 32px; }'), [])
  assert.deepEqual(check('.a { line-height: 20px; padding: 6px 16px; }'), [])
})

test('rejects off-grid horizontal lengths and negative side margins', () => {
  one('.a { padding: 0 6px; }', /horizontal/)
  one('.a { margin-left: -4px; }', /pulls a control by hand/)
  assert.deepEqual(check('.a {\n  /* edge-exempt: meets the card edge */\n  margin-left: -4px;\n}'), [])
})

test('rejects borders on the box, but not on a pseudo-element or a box out of the flow', () => {
  one('.a { border: 1px solid var(--border); }', /border 1px solid/)
  one('.a { border-bottom-width: 1px; }', /border-bottom-width/)
  assert.deepEqual(check('.a::after { border-bottom: 1px solid var(--border); content: ""; }'), [])
  assert.deepEqual(check('.a { border: 1px solid var(--border); position: absolute; }'), [])
  assert.deepEqual(check('.a { border: 0; }'), [])
})

test('rejects raw type, other radii and other icon sizes', () => {
  one('.a { font-size: 13px; }', /font-size 13px/)
  one('.a { font-family: Consolas; }', /font-family/)
  one('.a { font-weight: 800; }', /font-weight 800/)
  one('.a { border-radius: 6px; }', /border-radius 6px/)
  one('.icon { height: 22px; width: 18px; }', /icon height 22px/)
  assert.deepEqual(check('.a { font-size: var(--text-body); border-radius: 4px 4px 0 0; } .b svg { height: 18px; width: 18px; }'), [])
  assert.deepEqual(check('.a { font-size: 13px; }', { typography: false }), [])
})

test('outside src/ui, rejects the text role properties and font families', () => {
  const outside = (css) => cssViolations(css, 'x.module.css', { roles: true })
  assert.match(outside('.a { font-size: var(--text-meta-size); }').join('\n'), /--text-\* properties are the type of the text roles/)
  assert.match(outside('.a { height: var(--text-body-line); }').join('\n'), /height var\(--text-body-line\)/)
  assert.match(outside('.a { font-family: var(--font-code); }').join('\n'), /font-family var\(--font-code\); the font comes from a text role/)
  assert.deepEqual(outside('.a { font: inherit; font-family: inherit; margin-top: var(--grid); }'), [])
  assert.deepEqual(check('.a { font-family: var(--font-code); font-size: var(--text-meta-size); }'), [])
  assert.deepEqual(cssViolations('.a { font-size: var(--text-meta-size); }', 'x.module.css', { roles: true, typography: false }), [])
})

test('rejects rows that leave their alignment unsaid or align by baseline or top', () => {
  one('.a { display: flex; }', /leaves its alignment unsaid/)
  one('.a { align-items: baseline; display: flex; }', /baseline/)
  one('.a { align-items: flex-start; display: flex; }', /top alignment/)
  assert.deepEqual(check('.a { display: flex; flex-direction: column; }'), [])
  assert.deepEqual(check('.a { align-items: flex-start; display: flex; flex-direction: column; }'), [])
  assert.deepEqual(check('.a {\n  /* row-exempt: the mark sits on the first line */\n  align-items: flex-start;\n  display: flex;\n}'), [])
})

test('reads past comments and media queries, and keeps line numbers', () => {
  one('/* padding: 3px; */\n@media (forced-colors: active) {\n  .a { padding: 3px 0; }\n}', /:3: padding 3px 0/)
})
