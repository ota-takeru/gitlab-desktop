import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const BASELINES = 'tests/visual/screenshots'
const WORKFLOW = 'ui-preview.yml'
const ARTIFACT = 'screenshot-baselines'

/** The rebuilt PNGs that are new or differ byte for byte from the committed ones. Rebuilt images that match are left out. */
export function changedBaselines(rebuiltDir, baselineDir) {
  return readdirSync(rebuiltDir).filter((name) => name.endsWith('.png')).filter((name) => {
    const committed = join(baselineDir, name)
    return !existsSync(committed) || !readFileSync(join(rebuiltDir, name)).equals(readFileSync(committed))
  }).sort()
}

function run(command, args, options = {}) {
  return execFileSync(command, args, { encoding: 'utf8', ...options }).trim()
}

function git(...args) {
  return run('git', args)
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/** The run a dispatch on this commit started, which GitHub lists a few seconds after accepting it. */
function findDispatchedRun(branch, sha, startedAt) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const runs = JSON.parse(run('gh', ['run', 'list', '--workflow', WORKFLOW, '--branch', branch, '--event', 'workflow_dispatch', '--limit', '5', '--json', 'databaseId,headSha,createdAt']))
    const found = runs.find((entry) => entry.headSha === sha && Date.parse(entry.createdAt) >= startedAt - 60_000)
    if (found) return String(found.databaseId)
    sleep(5_000)
  }
  throw new Error('The rebuild was requested, but its run did not appear on GitHub.')
}

/**
 * Asks GitHub for the run's state every `intervalMs` until it completes, and returns its conclusion. A failed request
 * (such as a passing 504 from the API) is retried; only `maxErrors` failures in a row stop the wait.
 */
export function waitForRun(runId, { view = viewRun, wait = sleep, intervalMs = 20_000, maxErrors = 5 } = {}) {
  let errors = 0
  for (;;) {
    try {
      const { status, conclusion } = view(runId)
      errors = 0
      if (status === 'completed') return conclusion
    } catch (error) {
      errors += 1
      if (errors >= maxErrors) throw new Error(`Could not read the state of run ${runId} ${errors} times in a row: ${error instanceof Error ? error.message : error}`, { cause: error })
      console.warn(`Reading the state of run ${runId} failed (${errors} of ${maxErrors}); asking again.`)
    }
    wait(intervalMs)
  }
}

function viewRun(runId) {
  return JSON.parse(run('gh', ['run', 'view', runId, '--json', 'status,conclusion']))
}

/** Calls `action` until it succeeds, up to `attempts` times, waiting `delayMs` between tries. */
export function retry(action, { attempts = 4, delayMs = 15_000, wait = sleep, what = 'The request' } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return action()
    } catch (error) {
      if (attempt >= attempts) throw error
      console.warn(`${what} failed (${attempt} of ${attempts}); trying again.`)
      wait(delayMs)
    }
  }
}

/** Rebuilds the baselines on the CI runner for the pushed branch and commits only those that changed, returning their names. Nothing is pushed. */
export function rebuildBaselines() {
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
  if (branch === 'main' || branch === 'HEAD') throw new Error('Check out the branch whose baselines should change; main and a detached HEAD are refused.')
  // CI rebuilds the pushed commit, so other uncommitted work cannot change its images; only the baselines it overwrites must be clean.
  if (git('status', '--porcelain', '--', BASELINES)) throw new Error(`Commit or set aside the changes under ${BASELINES} first, so the rebuilt images do not overwrite them.`)
  const sha = git('rev-parse', 'HEAD')
  const remote = run('git', ['ls-remote', 'origin', `refs/heads/${branch}`]).split(/\s/u)[0]
  if (remote !== sha) throw new Error(`Push ${branch} first: CI rebuilds what is on GitHub, and origin has ${remote || 'no such branch'}.`)

  const startedAt = Date.now()
  execFileSync('gh', ['workflow', 'run', WORKFLOW, '--ref', branch, '-f', 'update_snapshots=true'], { stdio: 'inherit' })
  const runId = findDispatchedRun(branch, sha, startedAt)
  console.log(`Waiting for run ${runId}.`)
  const conclusion = waitForRun(runId)
  // The workflow rebuilds and uploads the images even when a check unrelated to them fails, so a failed run can still have them.
  const failed = conclusion !== 'success'
  if (failed) console.warn(`Run ${runId} ended with "${conclusion}". Taking the images it uploaded; read the run for what failed: gh run view ${runId} --log-failed`)

  const dir = mkdtempSync(join(tmpdir(), 'ui-rebaseline-'))
  try {
    try {
      retry(() => execFileSync('gh', ['run', 'download', runId, '--name', ARTIFACT, '--dir', dir], { stdio: 'inherit' }), { what: 'Downloading the rebuilt images' })
    } catch (error) {
      if (failed) throw new Error(`Run ${runId} ended with "${conclusion}" and its rebuilt images could not be downloaded, so nothing was committed.`, { cause: error })
      throw error
    }
    const changed = changedBaselines(dir, BASELINES)
    if (!changed.length) return []
    for (const name of changed) copyFileSync(join(dir, name), join(BASELINES, name))
    const paths = changed.map((name) => `${BASELINES}/${name}`)
    git('add', ...paths)
    const message = ['Rebuild the changed screenshots on the CI runner']
    if (failed) message.push(`Run ${runId} ended with "${conclusion}"; these are the images it rebuilt before or despite the failure.`)
    // Naming the paths keeps anything else that is staged out of this commit.
    git('commit', ...message.flatMap((paragraph) => ['-m', paragraph]), '--', ...paths)
    return changed
  } finally {
    rmSync(dir, { force: true, recursive: true })
    // Said again at the end, where it is not lost above the download's output.
    if (failed) console.warn(`Run ${runId} failed (${conclusion}): check what failed before trusting these images.`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const changed = rebuildBaselines()
    console.log(changed.length ? `Committed ${changed.length} baseline(s). Look at each one before pushing:\n${changed.map((name) => `  ${name}`).join('\n')}` : 'No baseline changed.')
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
