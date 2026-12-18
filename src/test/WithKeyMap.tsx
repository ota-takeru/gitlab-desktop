import { useRef, type ReactNode } from 'react'
import { CommandRegistry } from '../app/commands/CommandRegistry'
import type { KeyHandler } from '../app/commands/useCommands'

const noAppKeys: KeyHandler = () => false

/**
 * The key map ClientApp puts around the screens, for a screen rendered alone, so its layers' keys work as in the app.
 * `onKey` stands for the app's own keys, under every layer. As in the app, what is outside the screen (a popup, or an
 * element a test adds to the page) keeps its keys.
 */
export function keyMapWrapper(onKey: KeyHandler = noAppKeys) {
  return function WithKeyMap({ children }: { children: ReactNode }) {
    const scope = useRef<HTMLDivElement>(null)
    return <CommandRegistry onKey={onKey} scope={scope}><div ref={scope} style={{ display: 'contents' }}>{children}</div></CommandRegistry>
  }
}
