import { MarkdownBody } from '../../components/MarkdownBody'
import { HtmlDiff } from '../../features/mergeRequests/RenderedDiff'
import { parseDiff } from '../../features/mergeRequests/diffParser'

export const id = 'rendered-files'
export const title = 'Markdown alerts and HTML, and a diff of two rendered versions'
export const order = 130

const markdown = `> [!note]
> 注記です。\`> [!note]\` と書きます。

> [!tip]
> ヒントです。

> [!important]
> 重要な情報です。

> [!warning] 自分で付けた題名
> 警告です。

> [!caution]
> 危険な操作です。

<details>
<summary>折りたたみ</summary>

中の **Markdown** も表示します。

</details>

<kbd>Ctrl</kbd> + <kbd>K</kbd>、H<sub>2</sub>O、1 行目<br>2 行目
`

const lines = parseDiff('@@ -1,2 +1,2 @@\n <h3>Report</h3>\n-<p>Draft</p>\n+<p>Final</p>\n', 'report.html', 'report.html').lines

/** The alerts and the display tags of a Markdown body, and the frame that images and HTML share in a diff. */
export function Samples() {
  return <>
    <MarkdownBody body={markdown} />
    <HtmlDiff content={'<h3>Report</h3>\n<p>Final</p>'} deleted={false} isNew={false} lines={lines} />
  </>
}
