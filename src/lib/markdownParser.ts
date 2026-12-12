import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

/** Parses Markdown as GitLab's GFM base: CommonMark with tables, task lists, strikethrough, autolinks and footnotes. */
export const markdownParser = unified().use(remarkParse).use(remarkGfm)
