import remarkCjkFriendly from 'remark-cjk-friendly'
import remarkCjkFriendlyGfmStrikethrough from 'remark-cjk-friendly-gfm-strikethrough'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { type PluggableList, unified } from 'unified'

import { remarkGitLabMath } from './markdownMath'

/**
 * GitLab's GFM base: CommonMark with tables, task lists, strikethrough, autolinks and footnotes. Since 18.6 GitLab also
 * reads `**結論。**理由` as bold, which CommonMark does not where punctuation meets Chinese, Japanese or Korean text.
 * Math between dollar signs is here too, because what is inside it is not Markdown.
 */
export const gitLabMarkdownBase: PluggableList = [remarkGfm, remarkCjkFriendly, remarkCjkFriendlyGfmStrikethrough, remarkGitLabMath]

/** Parses Markdown as GitLab does, without its own syntax. */
export const markdownParser = unified().use(remarkParse).use(gitLabMarkdownBase)
