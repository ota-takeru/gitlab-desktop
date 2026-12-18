import assert from 'node:assert/strict'
import { test } from 'node:test'
import { domViolations } from './design-guard-dom.mjs'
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

test('only UI primitives can draw a border, even on a pseudo-element or with an exemption', () => {
  for (const rule of ['border: 1px solid var(--border)', 'border-bottom-width: 1px', 'border-width: 0 0 0 1px', 'border-style: solid']) {
    const css = '.a::after { ' + rule + '; position: absolute; /* grid-exempt: old */ }'
    one(css, /draw lines/)
    assert.deepEqual(cssViolations(css, 'src/ui/Surface.module.css'), [])
  }
  assert.deepEqual(check('.a { border: 0; }'), [])
})

test('rejects raw type, other radii and other icon sizes', () => {
  one('.a { font-size: 13px; }', /font-size 13px/)
  one('.a { font-family: Consolas; }', /font-family/)
  one('.a { font-weight: 800; }', /font-weight 800/)
  one('.a { border-radius: 6px; }', /border-radius 6px/)
  one('.icon { height: 22px; width: 18px; }', /icon height 22px/)
  assert.deepEqual(check('.a { font-size: var(--text-body); border-radius: var(--radius-sm) var(--radius-sm) 0 0; } .b svg { height: 18px; width: 18px; }'), [])
  assert.deepEqual(check('.a { font-size: 13px; }', { typography: false }), [])
})

test('outside src/ui, rejects the text role properties and font families', () => {
  const outside = (css) => cssViolations(css, 'x.module.css', { roles: true })
  assert.match(outside('.a { font-size: var(--text-meta-size); }').join('\n'), /--text-\* properties are the type of the text roles/)
  assert.match(outside('.a { height: var(--text-body-line); }').join('\n'), /height var\(--text-body-line\)/)
  assert.match(outside('.a { font-family: var(--font-code); }').join('\n'), /font-family var\(--font-code\); the font comes from a text role/)
  assert.deepEqual(outside('.a { font: inherit; font-family: inherit; margin-top: var(--space-1); }'), [])
  assert.deepEqual(check('.a { font-family: var(--font-code); font-size: var(--text-meta-size); }'), [])
  assert.deepEqual(cssViolations('.a { font-size: var(--text-meta-size); }', 'x.module.css', { roles: true, typography: false }), [])
})

test('layout components may set their own alignment', () => {
  assert.deepEqual(check('.a { display: flex; } .b { align-items: flex-start; }'), [])
})

test('reads past comments and media queries, and keeps line numbers', () => {
  one('/* padding: 3px; */\n@media (forced-colors: active) {\n  .a { padding: 3px 0; }\n}', /:3: padding 3px 0/)
})

test('uses named thresholds, layers, motion, easing and radii', () => {
  one('@media (min-width: 923px) { .a {} }', /unknown threshold/)
  one('@container (min-width: 321px) { .a {} }', /unknown threshold/)
  one('@media (prefers-reduced-motion: reduce) { .a {} }', /reduced motion/)
  one('.a { z-index: 1; }', /z-index/)
  one('.a { transition: opacity 100ms; }', /motion/)
  one('.a { animation: enter var(--motion-fast) ease-in-out; }', /easing/)
  one('.a { border-radius: 4px; }', /radius/)
  assert.deepEqual(cssViolations('@layer ui { @media (min-width: 900px) { .a { z-index: var(--z-raised); transition: opacity var(--motion-fast) var(--ease-enter); } } }', 'src/ui/Test.module.css'), [])
})

test('limits scroll owners and positioned layers', () => {
  one('.a { overflow-x: auto; }', /Scroll/)
  one('.a { overflow: hidden scroll; }', /Scroll/)
  one('.a { position: sticky; }', /restricted/)
  one('.a { position: fixed; }', /restricted/)
  one('.a { z-index: var(--z-raised); }', /restricted/)
  assert.deepEqual(cssViolations('.a { overflow: auto; }', 'src/ui/Scroll.module.css'), [])
  assert.deepEqual(cssViolations('.a { position: sticky; }', 'src/features/mergeRequests/CodeGrid.module.css'), [])
})

test('restricts measurements, observers, DOM lookups, timers and global pointer listeners by API and full path', () => {
  const calls = [
    'node?.getBoundingClientRect()',
    'new ResizeObserver(cb)',
    'new window.IntersectionObserver(cb)',
    'root.querySelector<HTMLElement>("button")',
    'root.querySelectorAll("div")',
    'node.closest("[data-row]")',
    'window.setTimeout(done, 0)',
    'requestAnimationFrame(done)',
    'window.addEventListener("pointermove", move)',
    'globalThis.addEventListener("mouseup", finish)',
  ]
  for (const call of calls) {
    const errors = domViolations('\n' + call, 'src/other/WindowedList.tsx')
    assert.equal(errors.length, 1, call)
    assert.match(errors[0], /WindowedList\.tsx:2:/u)
  }
  assert.deepEqual(domViolations('new IntersectionObserver(cb)', 'src/components/WindowedList.tsx'), [])
  assert.equal(domViolations('window.addEventListener("mouseup", finish)', 'src/components/WindowedList.tsx').length, 1)
  assert.deepEqual(domViolations('new ResizeObserver(cb)', 'src/ui/scrollController.ts'), [])
})

test('allows event target classification and ignores unrelated listeners, types, comments and text', () => {
  const file = 'src/features/Example.tsx'
  assert.deepEqual(domViolations(`
    const button = (event.target as Element).closest('button')
    node.addEventListener('pointermove', move)
    window.addEventListener('keydown', onKey)
    type Timer = ReturnType<typeof setTimeout>
    // node.getBoundingClientRect()
    const message = "document.querySelector('input')"
  `, file), [])
  assert.equal(domViolations('target.closest("aside")', file).length, 1)
  assert.equal(domViolations('event.target.querySelector("button")', file).length, 1)
})
