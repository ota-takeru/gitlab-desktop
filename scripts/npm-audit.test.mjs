import assert from 'node:assert/strict'
import { test } from 'node:test'

import { severeAdvisories, sortAdvisories } from './npm-audit.mjs'

const advisory = (id, severity) => ({ severity, source: 1, title: id, url: `https://github.com/advisories/${id}` })

test('finds the high and critical advisories, except an ignored one', () => {
  const report = {
    vulnerabilities: {
      picomatch: { via: [advisory('GHSA-fc5q-39xc-vjpf', 'high')] },
      fdir: { via: ['picomatch'] },
      minimatch: { via: [advisory('GHSA-g3hv-75wg-m249', 'moderate')] },
      other: { via: [advisory('GHSA-aaaa-bbbb-cccc', 'critical')] },
    },
  }
  assert.deepEqual(severeAdvisories(report, new Set(['GHSA-fc5q-39xc-vjpf'])), ['other: https://github.com/advisories/GHSA-aaaa-bbbb-cccc'])
})

test('blocks on an advisory of a shipped package and only reports one of a development package', () => {
  const shared = { via: [advisory('GHSA-aaaa-bbbb-cccc', 'high')] }
  const all = { vulnerabilities: { shared, vite: { via: [advisory('GHSA-dddd-eeee-ffff', 'critical')] } } }
  assert.deepEqual(sortAdvisories({ all, shipped: { vulnerabilities: { shared } } }), {
    blocking: ['shared: https://github.com/advisories/GHSA-aaaa-bbbb-cccc'],
    development: ['vite: https://github.com/advisories/GHSA-dddd-eeee-ffff'],
  })
})

test('passes reports with no vulnerabilities', () => {
  assert.deepEqual(sortAdvisories({ all: { vulnerabilities: {} }, shipped: { vulnerabilities: {} } }), { blocking: [], development: [] })
})
