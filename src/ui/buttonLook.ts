// The kinds of Button and ButtonLink (docs/base-ui-target-api.md, "Buttons"), and the MUI props that show them
// until s2-actions-internals builds the buttons on Base UI.

export type ButtonKind = 'primary' | 'secondary' | 'plain' | 'neutral' | 'quiet'

const variants = { primary: 'contained', secondary: 'outlined', plain: 'text', neutral: 'text', quiet: 'quiet' } as const

/** The MUI props of a kind. */
export function muiLook(kind: ButtonKind, danger: boolean | undefined, pressed: boolean | undefined) {
  // A pressed secondary button fills, and a pressed neutral one takes the primary colour, as the switches did.
  const variant = kind === 'secondary' && pressed ? 'contained' : variants[kind]
  const color = danger ? 'error' : kind === 'neutral' ? (pressed ? 'primary' : 'inherit') : 'primary'
  return { color, variant } as const
}
