import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'
import { beforeEach } from 'vitest'

import { editorMode } from '../app/preferences/editor'
import { setLocalePreference } from '../i18n/i18n'
import globalCss from '../ui/global.css?raw'

// How long findBy… and waitFor wait. Whole screens render in jsdom, and a busy PC has taken longer than the default 1 s
// to show one. A wait ends as soon as its condition holds, so only a failing test gets slower.
configure({ asyncUtilTimeout: 5_000 })

// jsdom has no layout for ranges. The rich editor measures its selection when it scrolls it into
// view, which happens after a focus timer, so without these an editor test fails now and then.
if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
}

// The app loads global.css first, which puts the cascade layers in order. Tests load only the styles of what they
// render, so without its order the layers would follow the order of the imports.
const layerOrder = document.createElement('style')
layerOrder.textContent = globalCss.match(/^@layer [^{;]+;$/gmu)!.join('\n')
document.head.prepend(layerOrder)

// Tests find elements by their Japanese text, so they run in Japanese whatever the machine's language.
await setLocalePreference('ja')

beforeEach(() => {
  // Most tests drive the plain Markdown input; rich editor tests opt in.
  editorMode.set('source')
})

// jsdom has no layout engine. Tests exercising visibility supply their own callbacks.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.IntersectionObserver ??= class {
  root = null
  rootMargin = '0px'
  scrollMargin = '0px'
  thresholds = [0]
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return [] }
}
