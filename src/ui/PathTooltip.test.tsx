import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Button } from './Button'
import { PathTooltip, PathTooltipGroup } from './PathTooltip'

describe('PathTooltip', () => {
  it('shares one popup and describes only the focused row', async () => {
    render(<PathTooltipGroup>
      <PathTooltip directory="src" name="first.ts" notes={['Reviewed']}><Button>First</Button></PathTooltip>
      <PathTooltip directory="src" name="second.ts" oldPath="old.ts"><Button>Second</Button></PathTooltip>
    </PathTooltipGroup>)
    const first = screen.getByRole('button', { name: 'First' })
    const second = screen.getByRole('button', { name: 'Second' })
    act(() => first.focus())
    expect(await screen.findByRole('tooltip')).toHaveTextContent('first.ts')
    await waitFor(() => expect(first).toHaveAccessibleDescription('src/ first.ts Reviewed'))
    expect(second).not.toHaveAttribute('aria-describedby')
    act(() => second.focus())
    await waitFor(() => {
      const popup = screen.getByRole('tooltip')
      expect(popup).toHaveTextContent('second.ts')
      expect(first).not.toHaveAttribute('aria-describedby')
      expect(second).toHaveAttribute('aria-describedby', popup.id)
    })
  })

  it('also works without a group', async () => {
    render(<PathTooltip directory="docs" name="readme.md" side="bottom" align="start"><Button>File</Button></PathTooltip>)
    const button = screen.getByRole('button', { name: 'File' })
    act(() => button.focus())
    expect(await screen.findByRole('tooltip')).toHaveTextContent('readme.md')
    await waitFor(() => expect(button).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id))
  })
})
