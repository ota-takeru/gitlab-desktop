import { startTransition, useLayoutEffect, useState } from 'react'

import { Tabs, type TabsProps } from '../ui/Tabs'

/**
 * Tabs whose value is the location, which the screens render in a transition. The strip shows the clicked tab at
 * once, and its underline moves with the click, instead of waiting for the next screen to render.
 *
 * Each screen kept by KeepAlive has its own strip. The clicked strip keeps showing the clicked tab while its screen
 * fades out under the next one, whose strip shows the same tab; once its screen is hidden, it shows its own value again.
 */
export function LocationTabs<V extends string | number>({ onValueChange, value, ...props }: TabsProps<V>) {
  const [chosen, setChosen] = useState<{ from: V | null; value: V } | null>(null)
  // Hidden (KeepAlive's Activity removes the effects), the screen shows its own tab when it comes back.
  useLayoutEffect(() => () => setChosen(null), [])
  // A click counts only for the value it was made on: a later location replaces it.
  const shown = chosen && chosen.from === value ? chosen.value : value
  return <Tabs {...props} onValueChange={(next: V) => { setChosen({ from: value, value: next }); startTransition(() => onValueChange?.(next)) }} value={shown} />
}
