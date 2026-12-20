import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Button } from './Button'
import { ButtonLink } from './ButtonLink'

it('shows a pressed outline as solid without losing the toggle state', () => {
  render(<>
    <Button variant="outline" pressed>Blame</Button>
    <Button variant="solid">Save</Button>
  </>)
  const pressed = screen.getByRole('button', { name: 'Blame', pressed: true })
  const solid = screen.getByRole('button', { name: 'Save' })
  expect(pressed.className).toBe(solid.className)
  expect(pressed).toHaveAttribute('data-tone', 'primary')
  expect(solid).not.toHaveAttribute('aria-pressed')
})

it('switches the neutral ghost tone when pressed and keeps the link role for a matching link', () => {
  const view = render(<Button tone="neutral" pressed={false}>Show</Button>)
  expect(screen.getByRole('button')).toHaveAttribute('data-tone', 'neutral')
  view.rerender(<>
    <Button tone="neutral" pressed>Show</Button>
    <ButtonLink href="#details">Details</ButtonLink>
  </>)
  const button = screen.getByRole('button', { pressed: true })
  expect(button).toHaveAttribute('data-tone', 'primary')
  expect(screen.getByRole('link').className).toBe(button.className)
})
