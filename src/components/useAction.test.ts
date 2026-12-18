import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { executeAction, useAction } from './useAction'

it('applies the confirmed result and waits for the read before notifying', async () => {
  const calls: string[] = []
  const result = await executeAction({
    id: 'save',
    confirm: async () => { calls.push('confirm'); return true },
    run: async () => { calls.push('write'); return 'saved' },
    applyToCache: value => calls.push(value),
    invalidates: async () => { await Promise.resolve(); calls.push('refresh') },
    done: () => calls.push('notify'),
  })
  expect(result).toBe('saved')
  expect(calls).toEqual(['confirm', 'write', 'saved', 'refresh', 'notify'])
})

it('keeps a refused or unconfirmed write from publishing success', async () => {
  const run = vi.fn(async () => false)
  const after = vi.fn()
  const action = { id: 'comment', run, succeeded: Boolean, applyToCache: after, invalidates: after, done: after }
  await executeAction({ ...action, confirm: async () => false })
  expect(run).not.toHaveBeenCalled()
  await executeAction(action)
  expect(run).toHaveBeenCalledTimes(1)
  expect(after).not.toHaveBeenCalled()
})

it('rejects a second click before render and releases the guard after an exception', async () => {
  const { result } = renderHook(() => useAction())
  const send = vi.fn(async () => { throw new Error('offline') })
  await act(async () => {
    const first = result.current.run(send)
    expect(result.current.isBusy()).toBe(true)
    await expect(result.current.run(send)).resolves.toBeUndefined()
    await expect(first).rejects.toThrow('offline')
  })
  expect(send).toHaveBeenCalledTimes(1)
  expect(result.current.busy).toBe(false)
  expect(result.current.isBusy()).toBe(false)
})
