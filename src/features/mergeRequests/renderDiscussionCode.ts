import { createElement, type ReactNode } from 'react'

import type { Position } from '../../types/gitlab'
import { DiscussionCode } from './DiscussionCode'

/** The code beside a line comment, for the threads' renderCodeContext; what it shows comes from DiscussionCodeProvider. */
export function renderDiscussionCode(position: Position): ReactNode {
  return hasLine(position) ? createElement(DiscussionCode, { position }) : null
}

export function hasLine(position: Position): boolean {
  return position.positionType === 'text' && (position.newLine !== undefined || position.oldLine !== undefined)
}
