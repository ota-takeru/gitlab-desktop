import { frame, hairline, panelFrame } from '../ui/lines'
import { markdownBody } from '../ui/markdownBody'
import { delayedReveal, paneResults } from '../ui/pane'
import { edgeRow, firstLine } from '../ui/rows'
import styles from './StyleHelperSamples.module.css'

/**
 * The CSS Modules style helpers of src/ui (s1-style-helpers), each drawn once, so their screenshots catch a change.
 * Stage 3 moves the screens from the sx helpers in src/components to these.
 */
export function StyleHelperSamples() {
  return (
    <div className={styles.grid}>
      <div className={styles.sample}>
        <span className={styles.label}>hairline</span>
        <div className={styles.boxes}>
          <div className={`${styles.box} ${hairline('bottom')}`}>bottom</div>
          <div className={`${styles.box} ${hairline('top', { tone: 'strong' })}`}>top, strong</div>
          <div className={`${styles.box} ${hairline('left', { tone: 'error', width: 3 })}`}>left, error, 3px</div>
          <div className={`${styles.box} ${hairline(['top', 'right', 'bottom', 'left'])}`}>four sides</div>
        </div>
      </div>
      <div className={styles.sample}>
        <span className={styles.label}>frame</span>
        <div className={styles.boxes}>
          <div className={`${styles.box} ${frame()}`}>divider</div>
          <div className={`${styles.box} ${frame({ tone: 'strong' })}`}>strong</div>
          <div className={`${styles.box} ${frame({ tone: 'primary' })}`}>primary</div>
          <div className={`${styles.box} ${frame({ tone: 'warning' })}`}>warning</div>
        </div>
      </div>
      <div className={styles.sample}>
        <span className={styles.label}>panelFrame</span>
        <div className={`${styles.panel} ${panelFrame()}`}>
          <div className={`${styles.panelRow} ${hairline('bottom')}`}>行がパネルの端まで届いても枠は上に描かれる</div>
          <div className={styles.panelRow}>2行目</div>
        </div>
      </div>
      <div className={styles.sample}>
        <span className={styles.label}>edgeRow（破線が行の端）</span>
        <div className={styles.edgeLines}>
          <div className={`${styles.row} ${edgeRow}`}>
            <button className={styles.frameless} data-frameless type="button">先頭</button>
            <span>edgeRow あり</span>
            <span><button className={styles.frameless} data-frameless type="button">末尾</button></span>
          </div>
          <div className={styles.row}>
            <button className={styles.frameless} data-frameless type="button">先頭</button>
            <span>edgeRow なし</span>
            <button className={styles.frameless} data-frameless type="button">末尾</button>
          </div>
        </div>
      </div>
      <div className={styles.sample}>
        <span className={styles.label}>firstLine</span>
        <div className={styles.mark}>
          <span className={firstLine('body2')}><span className={styles.dot} /></span>
          <span>印は折り返した文の1行目の中央に置かれる。2行目以降が増えても印の位置は変わらない。</span>
        </div>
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
