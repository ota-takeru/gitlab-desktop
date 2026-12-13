/** The id of an option of the SuggestionList `listId`, for the field's `aria-activedescendant`. */
export function suggestionId(listId: string, index: number) {
  return `${listId}-option-${index}`
}
