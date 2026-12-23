import { deepEqual } from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

// `npm run ui:check` runs every file of tests/visual, while CI names the files of each job.
test('CI runs every Playwright check of tests/visual once, and rebuilds only the compared screenshots', () => {
  const runs = [...readFileSync('.github/workflows/ui-preview.yml', 'utf8').matchAll(/run: npx playwright test (.+)$/gmu)].map((match) => match[1])
  const files = (commands) => commands.flatMap((command) => command.match(/tests\/visual\/[\w-]+\.visual\.ts/gu)).sort()
  const checks = runs.filter((command) => !command.includes('--update-snapshots'))
  const rebuilds = runs.filter((command) => command.includes('--update-snapshots'))

  deepEqual(files(checks), readdirSync('tests/visual').filter((name) => name.endsWith('.visual.ts')).map((name) => `tests/visual/${name}`).sort())
  deepEqual(files(rebuilds), files(checks.filter((command) => command.includes('catalog.visual.ts'))))
})
