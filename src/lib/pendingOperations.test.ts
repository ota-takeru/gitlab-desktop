import { invoke } from '@tauri-apps/api/core'
import { expect, it, vi } from 'vitest'
import { getPendingOperation } from './pendingOperations'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => true }))

const lookup = { iid: '7', projectId: '12', sessionId: 'session' }

it.each([
  ...['addAward', 'removeAward'].map((kind) => ({ kind, name: 'tada' })),
  { kind: 'markTodoDone', todoId: '9' },
  ...['retryJob', 'cancelJob', 'playJob'].map((kind) => ({ jobId: '4', kind, pipelineProjectId: '12' })),
  ...['retryPipeline', 'cancelPipeline'].map((kind) => ({ kind, pipelineId: '5', pipelineProjectId: '12' })),
])('restores a $kind receipt for manual verification', async (action) => {
  const receipt = { action: { ...action, iid: lookup.iid, projectId: lookup.projectId }, id: 'operation', startedAt: 123 }
  vi.mocked(invoke).mockResolvedValueOnce(receipt)
  await expect(getPendingOperation(lookup)).resolves.toEqual(receipt)
})

it.each(['futureAction', 'toString'])('keeps unknown action %s locked', async (kind) => {
  vi.mocked(invoke).mockResolvedValueOnce({ action: { iid: '7', kind, projectId: '12' }, id: 'operation', startedAt: 123 })
  await expect(getPendingOperation(lookup)).rejects.toThrow()
})
