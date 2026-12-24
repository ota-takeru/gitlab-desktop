import { isHtmlFilePath } from './htmlFiles'
import { isMarkdownFilePath } from './markdownFiles'

/** How a file can be shown other than as its lines: an `image` or a `video` has no lines to show, an `svg` has both. */
export type RenderedFileKind = 'markdown' | 'html' | 'svg' | 'image' | 'video'

/** The image formats the app shows; Rust tells them by the file's first bytes. */
const IMAGE = /\.(?:png|apng|jpe?g|jfif|gif|webp|avif|bmp|ico)$/iu
/** What GitLab shows in its player. Whether one plays is up to the codecs of the WebView. */
const VIDEO = /\.(?:mp4|m4v|mov|webm|ogv)$/iu

export function renderedFileKind(path: string | null | undefined): RenderedFileKind | null {
  if (!path) return null
  if (isMarkdownFilePath(path)) return 'markdown'
  if (isHtmlFilePath(path)) return 'html'
  if (/\.svg$/iu.test(path)) return 'svg'
  if (VIDEO.test(path)) return 'video'
  return IMAGE.test(path) ? 'image' : null
}

/** A file shown only as an image or a video, so its text is not read. */
export function isMediaPath(path: string | null | undefined): boolean {
  const kind = renderedFileKind(path)
  return kind === 'image' || kind === 'video'
}
