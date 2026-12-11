import { highlightLines } from './syntaxHighlight'
import type { HighlightRequest, HighlightResponse } from './highlightOffThread'

// Each request's runs are highlighted on their own, as `highlightLines` would on the page.
addEventListener('message', (event: MessageEvent<HighlightRequest>) => {
  const { id, language, runs } = event.data
  const response: HighlightResponse = { id, tokens: runs.map((texts) => highlightLines(texts, language)) }
  postMessage(response)
})
