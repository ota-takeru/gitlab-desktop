// Production build of a checkout with the fixture client switched on and its data made large.
// The runner builds each target with this file. PERF_ROOT is the checkout, PERF_OUT the output
// folder, and PERF_DIFF_LINES, PERF_FILES and PERF_THREADS give the size of the data. PERF_PROFILING
// switches React's profiling build on.
// The data is added by rewriting src/mock/fixtureIpc.ts while building, not in the app's code, so an
// older commit can be measured with the same data.
import path from 'node:path'
import { loadConfigFromFile, mergeConfig } from 'vite'

const root = path.resolve(process.env.PERF_ROOT ?? process.cwd())
const diffLines = Number(process.env.PERF_DIFF_LINES ?? 3000)
const files = Number(process.env.PERF_FILES ?? 40)
const threads = Number(process.env.PERF_THREADS ?? 60)

// A first file of `diffLines` lines, every fifth one changed, then `files` files of 120 lines; and
// `threads` general threads of 3 comments each, the newest last.
const generator = `
function __perfHunk(n, f) {
  const out = []
  for (let i = 0; i < n; i += 1) {
    const text = 'export function handler' + f + '_' + i + '(request: Request): Promise<Response> { return fetch(request.url, { method: "GET" }) }'
    if (i % 5 === 0) { out.push('-' + text); out.push('+' + text.replace('GET', 'POST')) }
    else out.push(' ' + text)
  }
  return '@@ -1,' + n + ' +1,' + n + ' @@\\n' + out.join('\\n') + '\\n'
}
function __perfDiffs(original) {
  const generated = Array.from({ length: ${files} + 1 }, (_, f) => ({ collapsed: false, deletedFile: false, newFile: false, renamedFile: false, tooLarge: false, oldPath: 'src/gen/file' + f + '.ts', newPath: 'src/gen/file' + f + '.ts', diff: __perfHunk(f === 0 ? ${diffLines} : 120, f) }))
  return [...generated, ...original]
}
function __perfDiscussions(original) {
  const author = original.flatMap((d) => d.notes).find((n) => n.author)?.author
  if (!author) return original
  const base = Date.parse('2026-01-01T00:00:00Z')
  const generated = Array.from({ length: ${threads} }, (_, t) => ({
    id: 'perf-discussion-' + t,
    individualNote: false,
    notes: Array.from({ length: 3 }, (_, n) => {
      const at = new Date(base + (t * 3 + n) * 60000).toISOString()
      return { id: 'perf-note-' + t + '-' + n, author, body: 'Thread ' + t + ', comment ' + n + '.\\n\\n' + 'The handler should check the response status before reading the body, and the retry needs a limit. '.repeat(3) + '\\n\\n\`\`\`ts\\nconst response = await fetch(request.url)\\nif (!response.ok) throw new Error(String(response.status))\\n\`\`\`', createdAt: at, updatedAt: at, system: false, resolvable: true, resolved: false, position: null }
    }),
  }))
  return [...original, ...generated]
}
`

const replacements = [
  ["case 'diffs': return find(request).diffs", "case 'diffs': return __perfDiffs(find(request).diffs)"],
  ["case 'discussions': return find(request).discussions", "case 'discussions': return __perfDiscussions(find(request).discussions)"],
  ["case 'notes': return find(request).discussions.flatMap", "case 'notes': return __perfDiscussions(find(request).discussions).flatMap"],
]

const largeData = {
  name: 'perf-large-data',
  enforce: 'pre',
  transform(code, id) {
    if (!/src[\\/]mock[\\/]fixtureIpc\.ts$/.test(id)) return
    let out = code
    for (const [from, to] of replacements) {
      if (!out.includes(from)) throw new Error(`perf: "${from}" not found in fixtureIpc.ts; update scripts/perf/vite.perf.config.mjs`)
      out = out.replace(from, to)
    }
    return generator + out
  },
}

// The fixture client is in development builds only.
const fixtureInProduction = {
  name: 'perf-fixture-in-production',
  enforce: 'pre',
  transform(code, id) {
    if (!/src[\\/]App\.tsx$/.test(id)) return
    const from = 'const FixtureApp = import.meta.env.DEV ?'
    if (!code.includes(from)) throw new Error('perf: the FixtureApp switch was not found in App.tsx; update scripts/perf/vite.perf.config.mjs')
    return code.replace(from, 'const FixtureApp = true ?')
  },
}

const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, path.join(root, 'vite.config.ts'), root)

const merged = mergeConfig(loaded.config, {
  root,
  // React's production build, without minifying, so a CPU profile names the functions.
  build: { outDir: path.resolve(process.env.PERF_OUT ?? path.join(root, 'output/perf/dist')), emptyOutDir: true, minify: false },
  // With PERF_PROFILING, React's production build that times each component's render (--render-audit).
  ...(process.env.PERF_PROFILING ? { resolve: { alias: [{ find: /^react-dom\/client$/, replacement: 'react-dom/profiling' }] } } : {}),
  logLevel: 'warn',
})

// First, before the app's own plugins: React Compiler (a `pre` Babel plugin) prints the code again, and the
// rewrites look for the source as it is written.
export default { ...merged, plugins: [largeData, fixtureInProduction, ...merged.plugins] }
