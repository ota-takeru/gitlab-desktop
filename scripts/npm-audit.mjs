import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/**
 * Advisories of shipped packages that may stay while no fixed version exists. Each needs a reason, and is removed once a
 * fix is out. Advisories of development packages need no entry: they never fail the check.
 */
export const IGNORED_ADVISORIES = new Set()

const SEVERE = new Set(['high', 'critical'])

/** The high or critical advisories in `npm audit --json` output that are not ignored, as "package: url". */
export function severeAdvisories(report, ignored = IGNORED_ADVISORIES) {
  const found = new Set()
  for (const [name, vulnerability] of Object.entries(report.vulnerabilities ?? {})) {
    for (const via of vulnerability.via ?? []) {
      // A string names the package the advisory came through; that package's own entry holds the advisory.
      if (typeof via !== 'object' || !SEVERE.has(via.severity)) continue
      const id = String(via.url ?? '').split('/').pop()
      if (!ignored.has(id)) found.add(`${name}: ${via.url ?? via.title ?? via.source}`)
    }
  }
  return [...found]
}

/**
 * Splits the advisories by whether the package reaches the app. `shipped` is the report of `npm audit --omit=dev`, which
 * keeps a package that both the app and a development tool use. Only those stop a merge or a release.
 */
export function sortAdvisories({ all, shipped }, ignored = IGNORED_ADVISORIES) {
  const blocking = severeAdvisories(shipped, ignored)
  return { blocking, development: severeAdvisories(all, ignored).filter((line) => !blocking.includes(line)) }
}

function audit(options = '') {
  // npm is a .cmd file on Windows and starts only through a shell; the whole command is one string, as Node no
  // longer accepts arguments beside `shell`.
  const result = spawnSync(`npm audit --json ${options}`.trim(), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true })
  let report
  try {
    report = JSON.parse(result.stdout)
  } catch {
    throw new Error(result.stderr || 'npm audit printed no JSON')
  }
  if (report.error) throw new Error(`npm audit failed: ${report.error.summary ?? JSON.stringify(report.error)}`)
  return report
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { blocking, development } = sortAdvisories({ all: audit(), shipped: audit('--omit=dev') })
    // On Actions a warning also shows on the run's page, where a passing step's log is seldom read.
    const prefix = process.env.GITHUB_ACTIONS ? '::warning title=npm advisory in a development package::' : 'Development package, not blocking: '
    for (const line of development) console.log(`${prefix}${line}`)
    if (blocking.length) {
      console.error(`High or critical npm advisories in shipped packages:\n${blocking.map((line) => `  ${line}`).join('\n')}`)
      process.exitCode = 1
    } else {
      console.log(`No high or critical npm advisory in a shipped package${IGNORED_ADVISORIES.size ? ` other than the ignored ${[...IGNORED_ADVISORIES].join(', ')}` : ''}.`)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
