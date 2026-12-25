import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { expect, it, onTestFinished, vi } from 'vitest'

import App from '../App'
import committedBudget from './renderBudget.json'
import { LIBRARY_NAMES, LIBRARY_PREFIXES, type RenderAudit, type RenderSummary } from '../lib/renderAudit'
import { installFakeIntersectionObserver, type FakeIntersectionObserver } from '../test/fakeIntersectionObserver'

/*
 * The render budget: the steps of npm run perf's scenario on the fixture client, with the number of renders each step
 * causes compared with renderBudget.json. A change that makes a step render more than the file allows fails here, and
 * the message names the components that render more. A change that makes it render less fails too, so that the file
 * keeps the gain: record the new numbers then, as docs/performance.md tells ("The render budget").
 *
 * jsdom lays nothing out. An IntersectionObserver that makes up a layout (src/test/fakeIntersectionObserver.ts) stands in
 * for the browser's, so that the diff renders the pieces near the view and the scrolling steps run, but what is in view
 * differs from a browser. The numbers are for finding a change, not for comparing with npm run perf.
 */

// Measure navigation with fresh data, as on a fast run. On a slower machine the same
// steps can cross the 30 s cache lifetime or the 60 s poll and count a refresh too.
vi.mock('./shared/QueryRefreshPolicy', async (importOriginal) => ({
  ...await importOriginal<typeof import('./shared/QueryRefreshPolicy')>(),
  useQueryRefreshAllowed: () => false,
}))
// A new screen shows once its reads are in, or after a second at most. On a slow machine the second passes first, and the
// answers that come after it (the reactions of the comments) render the screen again: 40% more renders in openMr. Here it
// waits for its reads however long they take, and a screen whose reads never end fails its step.
vi.mock('../app/stack/Preparation', async (importOriginal) => {
  const original = await importOriginal<typeof import('../app/stack/Preparation')>()
  return { Preparation: function Preparation(props: Parameters<typeof original.Preparation>[0]) { return original.Preparation({ ...props, timeoutMs: 300_000 }) } }
})
// A long first file in the MR the scenario opens, as npm run perf adds one (smaller, as jsdom is slow), so that its
// pieces render and empty as the diff scrolls.
const LONG_FILE_LINES = 600
vi.mock('../mock/gitlabFixtures', async (importOriginal) => {
  const original = await importOriginal<typeof import('../mock/gitlabFixtures')>()
  const longFile = () => {
    const lines: string[] = []
    for (let i = 0; i < LONG_FILE_LINES; i += 1) {
      const text = `export function handler${i}(request: Request): Promise<Response> { return send(request.url, { method: "GET" }) }`
      if (i % 5 === 0) lines.push(`-${text}`, `+${text.replace('GET', 'POST')}`)
      else lines.push(` ${text}`)
    }
    return `@@ -1,${LONG_FILE_LINES} +1,${LONG_FILE_LINES} @@\n${lines.join('\n')}\n`
  }
  return {
    ...original,
    createFixtureData: (now: number) => {
      const data = original.createFixtureData(now)
      const target = data.mergeRequests.find(({ mergeRequest }) => `${mergeRequest.projectId}-${mergeRequest.iid}` === '101-42')
      target?.diffs.unshift({ collapsed: false, deletedFile: false, newFile: false, renamedFile: false, tooLarge: false, oldPath: 'src/gen/long.ts', newPath: 'src/gen/long.ts', diff: longFile() })
      return data
    },
  }
})

interface StepBudget {
  /** Renders of components already there, needed or not; mounts are not counted. */
  rendered: number
  /** Renders that changed nothing. */
  wasted: number
  mounts: number
  /** Renders by component, for the components with at least MIN_LISTED; only for the message of a failure. */
  components: Record<string, number>
}

// The app's tsconfig has no Node types, which only this test needs: Node is reached without them.
const nodeProcess = (globalThis as { process?: { cwd: () => string; env: Record<string, string | undefined> } }).process
const updating = Boolean(nodeProcess?.env.RENDER_BUDGET_UPDATE)
/**
 * The highlighting worker and the queries end at slightly different times in each run. Most steps move by a few renders,
 * but openMr renders the tab it opens on once more in some runs, about 6% more renders; a regression this test is for, such
 * as Tooltips rendering again on each switch, moves a step far more.
 */
const allowed = (base: number) => Math.max(Math.ceil(base * 0.08), 20)
const MIN_LISTED = 10

const MR = '101-42'
const OTHER_MR = '101-39'
const DISCUSSION_TAB = 0
const CHANGES_TAB = 1
const SCROLL_STEPS = 20
const SCROLL_PX = 900

const audit = () => {
  const installed = (globalThis as { __renderAudit?: RenderAudit }).__renderAudit
  if (!installed) throw new Error('The render audit is not installed: src/test/renderAudit.setup.ts must run first.')
  return installed
}
const activeMain = () => document.querySelector('main[data-screen-active="true"]')
const activeTabPanel = () => activeMain()?.querySelector('[data-screen-active="true"]') ?? null
const tab = (index: number) => activeMain()?.querySelectorAll('[role=tab]')[index] ?? null
const tabSelected = (index: number) => tab(index)?.getAttribute('aria-selected') === 'true' && Boolean(activeTabPanel())
const changesShown = () => Boolean(activeTabPanel()?.querySelector('[data-diff-row=unified]'))
const listRow = (id: string) => document.querySelector(`[data-screen-active="true"] [data-list-row="true"][data-mr-id="${id}"]`)
const title = () => activeMain()?.querySelector('h1')?.textContent ?? null
// The MR's tab in the sidebar: a list item whose button is named with the MR's iid.
const sidebarTab = (iid: string) => [...document.querySelectorAll('li > [aria-label]')]
  .find((el) => new RegExp(`!${iid}([^0-9]|$)`).test(el.getAttribute('aria-label') ?? ''))
const click = (el: Element | null | undefined) => {
  if (!el) throw new Error('Nothing to click: the screen differs from what the scenario expects.')
  ;(el as HTMLElement).click()
}

/** Waits until 500 ms pass without a commit: queries, the worker and timers have done what the step started. */
async function settle() {
  let last = -1
  for (;;) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
    const commits = audit().peek().commits
    if (commits === last) return
    last = commits
  }
}

function budgetOf(summary: RenderSummary): StepBudget {
  const components = Object.fromEntries(summary.components
    .filter((c) => c.renders >= MIN_LISTED)
    .sort((a, b) => b.renders - a.renders || a.name.localeCompare(b.name))
    .map((c) => [c.name, c.renders]))
  return { rendered: summary.rendered, wasted: summary.wasted, mounts: summary.mounts, components }
}

/** The view of the active tab moves by `px` every 50 ms, SCROLL_STEPS times, as npm run perf scrolls it. */
async function scrollActiveTab(observers: FakeIntersectionObserver, px: number) {
  const panel = activeTabPanel()
  if (!panel) throw new Error('No tab to scroll: the screen differs from what the scenario expects.')
  for (let i = 0; i < SCROLL_STEPS; i += 1) {
    observers.scroll(panel, px)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

async function measure(name: string, action: () => void | Promise<void>, ready: () => boolean, steps: Record<string, StepBudget>) {
  audit().start()
  await act(async () => { await action() })
  await waitFor(() => { if (!ready()) throw new Error(`step ${name}: the screen did not get ready`) }, { timeout: 20_000 })
  await settle()
  steps[name] = budgetOf(audit().stop())
}

/** The components whose renders moved most from the budget, for the message. */
function moved(base: StepBudget, now: StepBudget): string {
  const names = new Set([...Object.keys(base.components), ...Object.keys(now.components)])
  return [...names]
    .map((name) => ({ name, from: base.components[name] ?? 0, to: now.components[name] ?? 0 }))
    .filter((c) => c.from !== c.to)
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))
    .slice(0, 8)
    .map((c) => `${c.name} ${c.from} → ${c.to}`)
    .join(', ')
}

function compare(budget: Record<string, StepBudget>, steps: Record<string, StepBudget>): string[] {
  const problems: string[] = []
  for (const [name, now] of Object.entries(steps)) {
    const base = budget[name]
    if (!base) { problems.push(`${name}: not in renderBudget.json`); continue }
    for (const key of ['rendered', 'wasted'] as const) {
      const diff = now[key] - base[key]
      if (Math.abs(diff) <= allowed(base[key])) continue
      problems.push(`${name}: ${key} ${base[key]} → ${now[key]} (${diff > 0 ? 'more' : 'fewer'} than the ±${allowed(base[key])} allowed). Moved most: ${moved(base, now) || 'only components under ' + MIN_LISTED + ' renders'}`)
    }
  }
  for (const name of Object.keys(budget)) if (!steps[name]) problems.push(`${name}: in renderBudget.json but no longer measured`)
  return problems
}

it('keeps the renders of each step within the render budget', async () => {
  // As in npm run perf: library components are left out of paths and origins.
  audit().setLibrary(LIBRARY_NAMES, LIBRARY_PREFIXES)
  window.history.replaceState(null, '', '/?fixture=ready')
  // The clock stands still, so that no read goes stale (30 s) while the steps run: a slow run would read again on the
  // switches, and those steps would render far more than a fast run's.
  vi.useFakeTimers({ toFake: ['Date'] })
  onTestFinished(() => { vi.useRealTimers() })
  const observers = installFakeIntersectionObserver()
  onTestFinished(() => observers.restore())
  const steps: Record<string, StepBudget> = {}

  // Load the lazy module outside the measured steps, even on a cold transform cache.
  await import('./mergeRequests/MergeRequestDetail')
  await measure('load', () => { render(<App />) }, () => Boolean(listRow(MR)), steps)
  await measure('openMr', () => click(listRow(MR)), () => Boolean(title()), steps)
  const mrTitle = title()
  await measure('changes', () => click(tab(CHANGES_TAB)), () => tabSelected(CHANGES_TAB) && changesShown(), steps)
  await measure('scrollDiff', () => scrollActiveTab(observers, SCROLL_PX), () => true, steps)
  await measure('discussion', () => click(tab(DISCUSSION_TAB)), () => tabSelected(DISCUSSION_TAB), steps)
  // npm run perf scrolls up from where the discussion opens, near its end; the made-up layout opens at the top.
  await measure('scrollDiscussion', () => scrollActiveTab(observers, SCROLL_PX), () => true, steps)
  await measure('returnChanges', () => click(tab(CHANGES_TAB)), () => tabSelected(CHANGES_TAB) && changesShown(), steps)
  await measure('returnDiscussion', () => click(tab(DISCUSSION_TAB)), () => tabSelected(DISCUSSION_TAB), steps)
  await measure('changesAgain', () => click(tab(CHANGES_TAB)), () => tabSelected(CHANGES_TAB) && changesShown(), steps)
  await measure('backToList', () => { fireEvent.keyDown(window, { key: 'Escape' }) }, () => Boolean(listRow(OTHER_MR)) && !window.location.hash.includes('mr='), steps)
  await measure('openOtherMr', () => click(listRow(OTHER_MR)), () => Boolean(title()) && title() !== mrTitle, steps)
  const otherTitle = title()
  await measure('switchMr', () => click(sidebarTab(MR.split('-')[1])), () => title() === mrTitle && tabSelected(CHANGES_TAB) && changesShown(), steps)
  await measure('switchOtherMr', () => click(sidebarTab(OTHER_MR.split('-')[1])), () => title() === otherTitle, steps)
  await measure('switchMrAgain', () => click(sidebarTab(MR.split('-')[1])), () => title() === mrTitle && tabSelected(CHANGES_TAB) && changesShown(), steps)

  if (updating) {
    const fsModule = 'node:fs'
    const { writeFileSync } = await import(/* @vite-ignore */ fsModule) as { writeFileSync: (file: string, text: string) => void }
    // Vitest runs from the repository's root.
    writeFileSync(`${nodeProcess?.cwd()}/src/features/renderBudget.json`, `${JSON.stringify(steps, null, 2)}\n`)
    return
  }
  expect(compare(committedBudget as Record<string, StepBudget>, steps), 'Renders moved from renderBudget.json; see "The render budget" in docs/performance.md').toEqual([])
}, 300_000)
