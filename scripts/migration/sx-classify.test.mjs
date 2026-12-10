import { deepEqual } from 'node:assert'
import { test } from 'node:test'

import { sxProps, summarize } from './sx-classify.mjs'

const classes = (text) => sxProps({ path: 'src/a.tsx', text }).map((prop) => prop.class)

test('sorts sx props by how a codemod could convert them', () => {
  const text = [
    "const a = <Box sx={{ minWidth: 0, display: 'flex', '&:hover': { opacity: 0.5 } }} />",
    "const b = <Box sx={{ color: 'text.secondary', mt: 1, gap: 2 }} />",
    "const c = <Box sx={{ ...hairline('top'), px: 1 }} />",
    "const d = <Box sx={firstLine('caption')} />",
    "const e = <Box sx={{ height: open ? 40 : 0 }} />",
    'const f = <Box sx={(theme) => ({ color: theme.palette.text.primary })} />',
    'const g = <Box sx={sharedSx} />',
    "const h = <Box sx={[{ p: 0 }, { display: 'none' }]} />",
  ].join('\n')
  deepEqual(classes(text), ['static', 'token', 'helper', 'helper', 'dynamic', 'dynamic', 'dynamic', 'static'])
})

test('counts the classes overall and by area', () => {
  const props = [
    { path: 'src/components/mock/A.tsx', class: 'static' },
    { path: 'src/features/mergeRequests/B.tsx', class: 'token' },
    { path: 'src/features/mergeRequests/C.tsx', class: 'token' },
    { path: 'src/App.tsx', class: 'dynamic' },
  ]
  deepEqual(summarize(props), {
    count: 4,
    total: { static: 1, token: 2, helper: 0, dynamic: 1 },
    byArea: {
      'src/components/mock': { static: 1, token: 0, helper: 0, dynamic: 0 },
      'src/features/mergeRequests': { static: 0, token: 2, helper: 0, dynamic: 0 },
      'src (root files)': { static: 0, token: 0, helper: 0, dynamic: 1 },
    },
  })
})
