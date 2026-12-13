import { createContext, useContext, type ReactNode } from 'react'

/*
 * What the parts of a Field share (src/ui/Field.tsx): FieldLabel tells the Field its label, and the control's
 * FieldOutline (src/ui/FieldOutline.tsx) tells it how the frame sits, so that the Field's root can place the label on
 * the frame's line and open the line's gap for it.
 */

/** What a control tells the Field around it about its frame. */
export interface FrameParts {
  /** Takes the width of its container. */
  fill?: boolean
  /** A block that takes the width of its container. */
  block?: boolean
  /** The label sits on the frame's line even while the control is empty and has no focus. */
  pinned?: boolean
  /** The control's own `disabled`, or else the Field's. */
  disabled?: boolean
}

export interface FieldContextValue {
  invalid: boolean
  disabled: boolean
  /** The label shown on the frame's line; undefined while there is none or it is visually hidden. */
  label: ReactNode | undefined
  setLabel: (label: ReactNode | undefined) => void
  setFrame: (frame: FrameParts) => void
}

export const FieldContext = createContext<FieldContextValue | null>(null)

/** The Field around a control, or null outside one. */
export function useField() {
  return useContext(FieldContext)
}
