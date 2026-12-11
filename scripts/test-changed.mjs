import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** The files to check: those that differ from where the branch left main, committed or not, and still exist. */
export function changedFiles(base = 'origin/main') {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').map((line) => line.trim()).filter(Boolean)
  const from = execFileSync('git', ['merge-base', base, 'HEAD'], { encoding: 'utf8' }).trim()
  return [...new Set([...git('diff', '--name-only', from), ...git('ls-files', '--others', '--exclude-standard')])].filter((path) => existsSync(path)).sort()
}

/** Splits the changed files into those ESLint checks and those Vitest finds the related tests of. */
export function selectChecks(files) {
  return {
    lint: files.filter((path) => /\.(?:[cm]?js|jsx|ts|tsx)$/u.test(path)),
    related: files.filter((path) => /^src\/.+\.(?:ts|tsx|css)$/u.test(path)),
  }
}

function run(command, args) {
  console.log(`> ${command} ${args.length > 6 ? `${args.slice(0, 6).join(' ')} … (${args.length} arguments)` : args.join(' ')}`)
  return spawnSync(command, args, { shell: process.platform === 'win32', stdio: 'inherit' }).status ?? 1
}

/** Runs ESLint on the changed files and Vitest on the tests related to them, instead of the whole suite. CI runs the rest. With `--list`, prints the changed files instead. */
function main() {
  const args = process.argv.slice(2)
  const files = changedFiles(args.find((arg) => !arg.startsWith('--')))
  // `--list` only prints the changed files, so another session can see what a step in progress touches.
  if (args.includes('--list')) {
    console.log(files.join('\n'))
    return
  }
  const { lint, related } = selectChecks(files)
  const statuses = []
  if (lint.length) statuses.push(run('npx', ['eslint', ...lint]))
  if (related.length) statuses.push(run('npx', ['vitest', 'related', '--run', '--passWithNoTests', ...related]))
  if (!lint.length && !related.length) console.log('No changed file to check.')
  process.exit(statuses.some(Boolean) ? 1 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
