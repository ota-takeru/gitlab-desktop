import { deepEqual } from 'node:assert'
import { test } from 'node:test'

import { selectChecks } from './test-changed.mjs'

test('lints the changed scripts and sources, and finds the tests related to the changed sources', () => {
  deepEqual(selectChecks(['README.md', 'scripts/a.mjs', 'src/ui/Tag.tsx', 'src/ui/Tag.module.css', 'tests/visual/catalog.visual.ts', 'src/lib/x.test.ts']), {
    lint: ['scripts/a.mjs', 'src/ui/Tag.tsx', 'tests/visual/catalog.visual.ts', 'src/lib/x.test.ts'],
    related: ['src/ui/Tag.tsx', 'src/ui/Tag.module.css', 'src/lib/x.test.ts'],
  })
})
