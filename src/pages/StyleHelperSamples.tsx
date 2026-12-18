import { markdownBody } from '../components/markdownTypography'
import { delayedReveal, paneResults } from '../components/paneMotion'
import { createPreference, usePreference } from '../app/preferences/store'
import { Bar, Media, Row } from '../ui/Row'
import { Button } from '../ui/Button'
import { Stack, Surface, Divider, VisuallyHidden } from '../ui/Surface'
import { Scroll } from '../ui/Scroll'
import { Split } from '../ui/Split'
import styles from './StyleHelperSamples.module.css'

const sampleWidth = createPreference<number>('catalog-split-width', raw => {
  const width = Number(raw)
  return width >= 160 && width <= 400 ? width : undefined
}, 240, { scope: 'device' })

export function StyleHelperSamples() {
  const [width, setWidth] = usePreference(sampleWidth)
  return (
    <div className={styles.grid}>
      <Stack gap={8}>
        <span className={styles.label}>Stack / Surface / Divider</span>
        <Surface level="surface" radius="sm" outline="panel" padding={12}>
          <Stack divided>
            <Bar start={<Button>先頭</Button>} end={<Button>末尾</Button>}>Bar</Bar>
            <Row align="top" gap={8}><Media line="body"><span className={styles.dot} /></Media><span>Media<br />複数行のテキスト</span></Row>
          </Stack>
          <Divider />
        </Surface>
      </Stack>
      <Stack gap={8}>
        <span className={styles.label}>Scroll / VisuallyHidden</span>
        <Scroll className={styles.viewport}>
          <VisuallyHidden>スクロール例</VisuallyHidden>
          {Array.from({ length: 12 }, (_, index) => <div key={index}>項目 {index + 1}</div>)}
        </Scroll>
      </Stack>
      <div className={styles.wide}>
        <span className={styles.label}>Split / ResizeHandle</span>
        <Split start={{ content: <span>一覧 ({width}px)</span>, label: '一覧の幅', width, min: 160, max: 400, defaultWidth: 240, onWidthChange: setWidth }}>
          <span>詳細</span>
        </Split>
      </div>
      <div className={styles.sample}>
        <span className={styles.label}>paneResults / delayedReveal</span>
        <div className={styles.boxes}>
          <div className={`${styles.results} ${paneResults(false)}`}><span>新しい結果</span><span>2件目</span></div>
          <div className={`${styles.results} ${paneResults(true)}`}><span>前の結果（薄く表示）</span><span>2件目</span></div>
        </div>
        <div className={`${styles.placeholder} ${delayedReveal}`} />
      </div>
      {(['body2', 'body1'] as const).map((size) => (
        <div className={`${styles.sample} ${styles.wide}`} key={size}>
          <span className={styles.label}>markdownBody('{size}')</span>
          <div className={markdownBody(size)}>
            <h1>見出し1</h1>
            <p>段落の文です。<code>inline code</code> と <span className="idiff addition">追加</span>・<span className="idiff deletion">削除</span> を含みます。</p>
            <h2>見出し2</h2>
            <p>次のリストへつながる文:</p>
            <ul><li>項目1</li><li>項目2<ul><li>入れ子</li></ul></li></ul>
            <h3>見出し3</h3>
            <blockquote><p>引用の文です。</p></blockquote>
            <pre>const enabled = true</pre>
            <div data-table-scroll=""><table><thead><tr><th>列1</th><th>列2</th></tr></thead><tbody><tr><td>値1</td><td>値2</td></tr></tbody></table></div>
            <hr />
            <h4>見出し4</h4>
            <p>最後の段落です。</p>
          </div>
        </div>
      ))}
    </div>
  )
}
