import type { HistoryCursor } from './lineHistory'

export type FileDisplay =
  | { kind: 'unavailable'; reason: 'none-selected' | 'omitted' | 'too-large' | 'unparsed' }
  | { kind: 'history'; start: HistoryCursor }
  | { kind: 'file'; render: 'source' | 'markdown' | 'html' }
  | { kind: 'diff'; render: 'lines'; layout: 'unified' | 'split' }
  | { kind: 'diff'; render: 'markdown' }

// Search spans files and can navigate away from the current display.
const base = { wrap: false, ruler: false, toc: false, blame: false, comments: false, gaps: false, search: true, markdown: false }
const features = {
  unavailable: base,
  history: base,
  file: {
    source: { ...base, wrap: true, blame: true },
    markdown: { ...base, blame: true },
    html: base,
  },
  diff: {
    lines: { ...base, wrap: true, ruler: true, toc: true, blame: true, comments: true, gaps: true, markdown: true },
    markdown: { ...base, toc: true, blame: true, markdown: true },
  },
}

export function displayFeatures(display: FileDisplay) {
  return display.kind === 'file' ? features.file[display.render]
    : display.kind === 'diff' ? features.diff[display.render]
    : features[display.kind]
}
