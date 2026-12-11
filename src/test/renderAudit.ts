import { act } from '@testing-library/react'

import type { ComponentSummary, RenderAudit, RenderSummary } from '../lib/renderAudit'

// The audit is installed for every test file before react-dom loads (renderAudit.setup.ts); it
// records only inside recordRenders.

/** Records the renders the action causes, React's work included. */
export async function recordRenders(action: () => void | Promise<void>): Promise<RenderSummary> {
  const audit = (globalThis as { __renderAudit?: RenderAudit }).__renderAudit
  if (!audit) throw new Error('The render audit is not installed: src/test/renderAudit.setup.ts must run first.')
  audit.start()
  try {
    await act(action)
  } catch (error) {
    audit.stop()
    throw error
  }
  return audit.stop()
}

/** One component's numbers in a summary; zeros when it did not render. */
export function rendersOf(summary: RenderSummary, name: string): ComponentSummary {
  return summary.components.find((c) => c.name === name)
    ?? { name, renders: 0, mounts: 0, wasted: 0, parent: 0, identity: 0, identityKeys: {}, selfMs: 0, wastedMs: 0, neededMs: 0, path: '' }
}
