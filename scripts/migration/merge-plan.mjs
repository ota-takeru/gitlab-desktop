import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const DRIVER = 'migration-plan'

/**
 * The ceilings after a merge: a key changed on one side takes that side's value. A key both sides lowered takes the
 * lower value: the merged code has the uses that both sides removed taken away, so its count is at most either value.
 * A key that a side raised, because it added MUI, takes both changes added to the base. Run `--ratchet` after the
 * merge to reach the counts of the merged code.
 */
export function mergeCeilings(base = {}, ours = {}, theirs = {}) {
  const keys = [...new Set([...Object.keys(ours), ...Object.keys(theirs)])]
  const merged = {}
  for (const key of keys) {
    const [o, a, b] = [base[key], ours[key], theirs[key]]
    let value
    if (a === b || b === o) value = a
    else if (a === o) value = b
    else if (typeof a === 'number' && typeof b === 'number') value = typeof o === 'number' && (a > o || b > o) ? a + b - o : Math.min(a, b)
    else value = a ?? b
    if (value !== undefined) merged[key] = value
  }
  return merged
}

/**
 * Merges the plan file as git's merge driver does: the ceilings by `mergeCeilings`, the rest line by line with
 * `git merge-file`. Writes the result over `oursPath` and returns the number of conflicts left in it.
 */
export function mergePlanFiles(basePath, oursPath, theirsPath) {
  const texts = [basePath, oursPath, theirsPath].map((path) => readFileSync(path, 'utf8'))
  const eol = texts[1].includes('\r\n') ? '\r\n' : '\n'
  let plans
  try {
    plans = texts.map((text) => JSON.parse(text))
  } catch {
    plans = null
  }
  const dir = mkdtempSync(join(tmpdir(), 'merge-plan-'))
  try {
    const files = ['base', 'ours', 'theirs'].map((name) => join(dir, name))
    texts.forEach((text, index) => {
      let out = text
      if (plans) {
        // Both sides get the same ceilings, so `git merge-file` sees the same change on both and keeps it.
        const plan = index === 0 ? plans[0] : { ...plans[index], ceilings: mergeCeilings(plans[0].ceilings, plans[1].ceilings, plans[2].ceilings) }
        out = `${JSON.stringify(plan, null, 2)}\n`
      }
      writeFileSync(files[index], out.replace(/\r\n/gu, '\n'))
    })
    let conflicts = 0
    try {
      execFileSync('git', ['merge-file', '-L', 'ours', '-L', 'base', '-L', 'theirs', files[1], files[0], files[2]], { stdio: 'ignore' })
    } catch (error) {
      conflicts = typeof error.status === 'number' && error.status > 0 ? error.status : 1
    }
    writeFileSync(oursPath, readFileSync(files[1], 'utf8').replace(/\n/gu, eol))
    return conflicts
  } finally {
    rmSync(dir, { force: true, recursive: true })
  }
}

/** Registers this script as the merge driver that .gitattributes names for the plan file. Worktrees share the setting. */
function install() {
  execFileSync('git', ['config', `merge.${DRIVER}.name`, 'Base UI migration plan: ceilings take the lower value'])
  execFileSync('git', ['config', `merge.${DRIVER}.driver`, 'node scripts/migration/merge-plan.mjs %O %A %B'])
  console.log(`Registered the merge driver "${DRIVER}" for scripts/migration/base-ui-plan.json.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args[0] === '--install') {
    install()
  } else if (args.length === 3) {
    process.exit(mergePlanFiles(...args) ? 1 : 0)
  } else {
    console.error('Usage: node scripts/migration/merge-plan.mjs --install | <base> <ours> <theirs>')
    process.exit(2)
  }
}
