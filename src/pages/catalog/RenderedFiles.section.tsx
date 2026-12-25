import { MarkdownBody } from '../../components/MarkdownBody'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { VideoPlayer } from '../../components/VideoPlayer'
import { HtmlDiff } from '../../features/mergeRequests/RenderedDiff'
import { parseDiff } from '../../features/mergeRequests/diffParser'
import { sampleVideo } from '../../mock/sampleVideo'

export const id = 'rendered-files'
export const title = 'Markdown alerts, HTML, math, code and videos, and a diff of two rendered versions'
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

>>>
\`>>>\` の行で囲んだ引用です。

面積は $a^2$ です。$$\\frac{1}{2} b h$$
>>>

\`\`\`ts
// 上限を超えたら打ち切る
const limit = 20
export function take<T>(items: T[]) { return items.slice(0, limit) }
\`\`\`
`

const attached = '調査結果です。[調査メモ.md](/uploads/0123abcd/調査メモ.md) と [ログ.zip](/uploads/0123abcd/ログ.zip) を見てください。\n\n対象 MR: https://fixture.invalid/team/desktop/-/merge_requests/12（Draft、`fix-key` → `main`）'

const lines = parseDiff('@@ -1,2 +1,2 @@\n <h3>Report</h3>\n-<p>Draft</p>\n+<p>Final</p>\n', 'report.html', 'report.html').lines

/** The alerts, the display tags, a quote between two lines, math and coloured code of a Markdown body, the links of attached files with their download buttons, a video and one that cannot be played, and the frame that images and HTML share in a diff. */
export function Samples() {
  return <>
    <MarkdownBody body={markdown} />
    <MarkdownLinkProvider instanceUrl="https://fixture.invalid" open={() => undefined} projectUrl="https://fixture.invalid/team/desktop" sessionId="catalog"><MarkdownBody body={attached} /></MarkdownLinkProvider>
    <VideoPlayer name="操作.webm" size="text" src={sampleVideo} width={320} />
    <VideoPlayer name="操作.mov" size="text" src="data:," />
    <HtmlDiff content={'<h3>Report</h3>\n<p>Final</p>'} deleted={false} isNew={false} lines={lines} />
  </>
}
