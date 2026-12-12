import { textClass } from '../../ui/textClass'

/** The type of a changed-lines marker: ChangeMarker's own span, and the markers rendered Markdown draws (lib/markdownReview.ts). */
export const changeMarkerType = textClass('meta', { mono: true, weight: 'bold', line: 16 })
