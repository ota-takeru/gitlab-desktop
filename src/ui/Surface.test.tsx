import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Bar, Media } from './Row'
import { Divider, Stack, Surface, VisuallyHidden } from './Surface'

it('keeps the original element and its focus when a bar gains a divider', () => {
  const ref = createRef<HTMLElement>()
  const bar = (divided: boolean) => (
    <Surface renderAs={Bar} as="nav" ref={ref} divider={divided ? 'bottom' : undefined}
      start={<button>Back</button>} end={<button>Next</button>}>
      Review
    </Surface>
  )
  const view = render(bar(false))
  const nav = screen.getByRole('navigation')
  const next = screen.getByRole('button', { name: 'Next' })
  next.focus()
  view.rerender(bar(true))
  expect(ref.current).toBe(nav)
  expect(view.container.firstElementChild).toBe(nav)
  expect(next).toHaveFocus()
  expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
})

it('keeps inline marks, accessible text and the separator direction', () => {
  const mark = createRef<HTMLElement>()
  render(<Stack>
    <button><Media as="span" ref={mark} line="body"><VisuallyHidden>Refresh</VisuallyHidden></Media></button>
    <Divider vertical />
  </Stack>)
  expect(mark.current?.tagName).toBe('SPAN')
  expect(screen.getByRole('button', { name: 'Refresh' })).toContainElement(mark.current)
  expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', 'vertical')
})
