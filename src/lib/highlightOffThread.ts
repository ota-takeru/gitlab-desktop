import { highlightLines, type SyntaxToken } from './syntaxHighlight'

export interface HighlightRequest { id: number; language: string; runs: string[][] }
export interface HighlightResponse { id: number; tokens: SyntaxToken[][][] }

interface Job { language: string; resolve: (tokens: SyntaxToken[][][]) => void; runs: string[][] }

/** The worker, null where none can run (tests, or one that failed to start), undefined until first needed. */
let worker: Worker | null | undefined
let nextId = 0
const jobs = new Map<number, Job>()

function start(): Worker | null {
  if (worker !== undefined) return worker
  if (typeof Worker === 'undefined') return (worker = null)
  try {
    worker = new Worker(new URL('./syntaxHighlight.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return (worker = null)
  }
  worker.addEventListener('message', (event: MessageEvent<HighlightResponse>) => {
    const job = jobs.get(event.data.id)
    jobs.delete(event.data.id)
    job?.resolve(event.data.tokens)
  })
  // A worker that cannot load or breaks hands its jobs back to the page, which highlights from then on.
  worker.addEventListener('error', () => {
    worker?.terminate()
    worker = null
    for (const job of jobs.values()) job.resolve(job.runs.map((texts) => highlightLines(texts, job.language)))
    jobs.clear()
  })
  return worker
}

/** Whether `highlightOffThread` can highlight away from the page here. */
export function canHighlightOffThread(): boolean {
  return start() !== null
}

/**
 * The tokens of each run of lines, highlighted in a worker so a long file does not hold up the page.
 * Where no worker runs, the runs are highlighted on the page, in a task after this one.
 */
export function highlightOffThread(runs: string[][], language: string): Promise<SyntaxToken[][][]> {
  const target = start()
  // Each in a task of its own, so the runs of a file whose worker failed are coloured between frames.
  if (!target) return new Promise((resolve) => setTimeout(() => resolve(runs.map((texts) => highlightLines(texts, language)))))
  const id = nextId++
  return new Promise((resolve) => {
    jobs.set(id, { language, resolve, runs })
    target.postMessage({ id, language, runs } satisfies HighlightRequest)
  })
}
