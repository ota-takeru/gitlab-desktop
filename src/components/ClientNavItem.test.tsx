import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ClientNavItem } from './ClientNavItem'

describe('ClientNavItem', () => {
  it('describes a disabled item by why it can not be used', () => {
    render(<ul><ClientNavItem collapsed={false} disabled icon={null} label="MR" selected={false} title="MR" /></ul>)
    expect(screen.getByRole('button', { name: 'MR' })).toHaveAccessibleDescription('GitLabに接続すると使えます')
  })

  it('gives an enabled item no description', () => {
    render(<ul><ClientNavItem collapsed={false} icon={null} label="MR" selected={false} title="MR" /></ul>)
    expect(screen.getByRole('button', { name: 'MR' })).not.toHaveAttribute('aria-describedby')
  })
})
