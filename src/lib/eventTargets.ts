/** Text input keeps its own keys, so letter shortcuts and list movement leave these alone. */
export function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="combobox"], [contenteditable="true"]') !== null)
}

/** Native and React key handlers must leave the conversion to the input method. */
export function isComposing(event: { isComposing: boolean } | { nativeEvent: { isComposing: boolean } }) {
  return ('nativeEvent' in event ? event.nativeEvent : event).isComposing
}
