/** All read-only Markdown viewers share the same supported extensions, those GitLab renders as Markdown. */
export function isMarkdownFilePath(path: string | null | undefined): boolean {
  return Boolean(path && /\.(?:md|markdown|mdown|mkdn?|rmd)$/iu.test(path))
}
