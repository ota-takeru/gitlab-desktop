import { usePendingHash } from '../app/router/navigation'
import { parseLocation } from '../app/router/location'

import { Tabs, type TabsProps } from '../ui/Tabs'

/**
 * Tabs whose value is the location, which the screens render in a transition. The strip shows the clicked tab at
 * once, and its underline moves with the click, instead of waiting for the next screen to render.
 *
 * Each screen kept by ScreenStack has its own strip. The clicked strip keeps showing the clicked tab while its screen
 * fades out under the next one, whose strip shows the same tab; once its screen is hidden, it shows its own value again.
 */
export function LocationTabs<V extends string | number>({ onValueChange, value, ...props }: TabsProps<V>) {
  const { place } = parseLocation(usePendingHash())
  const pending = place.kind === 'project' || place.kind === 'user' ? place.tab : null
  return <Tabs {...props} onValueChange={onValueChange} value={pending === null ? value : pending as V} />
}
