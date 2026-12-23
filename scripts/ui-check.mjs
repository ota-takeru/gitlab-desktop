import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'

// Every Playwright check of tests/visual, against the committed baselines, for a local run before a push: CI runs the
// same files, and a failure in any of them stops a merge and a release. A file name given as an argument runs only it.

const head = () => spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim()

// A free port the OS picks, so checks run at once in other worktrees, or beside `npm run dev` on 1420, do not collide.
const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, 'localhost', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
const port = process.env.UI_PORT || String(await freePort())

const startHead = head()
const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--retries=1', ...process.argv.slice(2)], {
  env: { ...process.env, UI_SNAP_BASELINES: 'committed', UI_PORT: port },
  stdio: 'inherit',
})
if (result.error) console.error(result.error.message)
// The dev server shows whatever this checkout holds now, so a pass after another branch came in says nothing about this one.
if (head() !== startHead) {
  console.error(`This checkout moved from ${startHead} to ${head()} during the check, so the result is not about one commit. Run it again, in a worktree of its own if another session uses this folder.`)
  process.exit(1)
}
process.exit(result.status ?? 1)
