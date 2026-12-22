import { isHtmlFilePath } from './htmlFiles'
import { isMarkdownFilePath } from './markdownFiles'

/** How a file can be shown other than as its lines: an `image` has no lines to show, an `svg` has both. */
export type RenderedFileKind = 'markdown' | 'html' | 'svg' | 'image'

/** The image formats the app shows; Rust tells them by the file's first bytes. */
const IMAGE = /\.(?:png|apng|jpe?g|jfif|gif|webp|avif|bmp|ico)$/iu

export function renderedFileKind(path: string | null | undefined): RenderedFileKind | null {
  if (!path) return null
  if (isMarkdownFilePath(path)) return 'markdown'
  if (isHtmlFilePath(path)) return 'html'
  if (/\.svg$/iu.test(path)) return 'svg'
  return IMAGE.test(path) ? 'image' : null
}

/** A file shown only as an image, so its text is not read. */
export function isImageOnlyPath(path: string | null | undefined): boolean {
  return renderedFileKind(path) === 'image'
}
