import assert from 'node:assert/strict'
import test from 'node:test'

import { iconModule, run, sourceFile } from './icons-generate.mjs'

test('maps a MUI icon name to its source file', () => {
  assert.equal(sourceFile('Inventory2Outlined'), 'outlined/inventory_2.svg')
  assert.equal(sourceFile('CallMergeRounded'), 'round/call_merge.svg')
  assert.equal(sourceFile('ExpandMore'), 'filled/expand_more.svg')
})

test('writes one path as an element and several as a keyed list', () => {
  assert.match(iconModule('A', '<svg viewBox="0 0 24 24"><path d="M1 1z"/></svg>', 'filled/a.svg'), /createIcon\(<path d="M1 1z" \/>, 'A'\)/u)
  assert.match(iconModule('B', '<svg><path d="M1z"/><path fill-opacity=".3" d="M2z"/></svg>', 'filled/b.svg'), /\[<path key="0" d="M1z" \/>, <path key="1" fillOpacity="\.3" d="M2z" \/>\]/u)
  assert.throws(() => iconModule('C', '<svg><circle r="1"/></svg>', 'filled/c.svg'), /only <path>/u)
})

test('the generated icons are up to date and nothing imports @mui/icons-material', () => {
  assert.deepEqual(run({ check: true }).problems, [])
})
