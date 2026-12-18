import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Freshness, ReadView } from './ReadView'
import { readOf, type ReadState } from './read'

function Sample({ state }: { state: ReadState<string[]> }) {
  return <>
    <span><Freshness state={state} /></span>
    <ReadView state={state} loading="Loading" isEmpty={data => !data.length} empty="Empty">
      {data => <input defaultValue={data.join(',')} />}
    </ReadView>
  </>
}

it('keeps the timestamp, editor and input when a refresh fails and replaces the timestamp after recovery', () => {
  const state = { data: ['saved'], snapshot: { fetchedAt: 1720000000000 }, stale: true, error: null }
  const { rerender } = render(<Sample state={state} />)
  const saved = screen.getByText(/保存済み · /u).textContent
  const input = screen.getByRole('textbox')
  fireEvent.input(input, { target: { value: 'editing' } })
  rerender(<Sample state={{ ...state, refreshing: true }} />)
  expect(screen.getByText(/更新中/u)).toHaveTextContent(saved!)
  rerender(<Sample state={{ ...state, error: new Error('offline') }} />)
  expect(screen.getByText('offline')).toBeInTheDocument()
  expect(screen.getByText(saved!)).toBeInTheDocument()
  expect(screen.getByRole('textbox')).toHaveValue('editing')
  rerender(<Sample state={{ ...state, snapshot: { fetchedAt: 1720003600000 } }} />)
  expect(screen.queryByText('offline')).toBeNull()
  expect(screen.queryByText(saved!)).toBeNull()
})

it('distinguishes checking, initial load, failure, and a saved empty page without a timestamp', () => {
  const state = { data: null, error: null }
  expect(readOf({ ...state, checkingSavedData: true }).phase).toBe('checking')
  const { rerender } = render(<Sample state={state} />)
  expect(screen.getByText('Loading')).toBeInTheDocument()
  rerender(<Sample state={{ ...state, error: new Error('failed') }} />)
  expect(screen.getByText('failed')).toBeInTheDocument()
  rerender(<Sample state={{ data: [], error: null, stale: true }} />)
  expect(screen.getByText('保存済み')).toBeInTheDocument()
  expect(screen.getByText('Empty')).toBeInTheDocument()
})
