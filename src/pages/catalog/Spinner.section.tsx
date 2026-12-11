import { Spinner } from '../../ui/Spinner'
import shared from './samples.module.css'

export const id = 'spinner'
export const title = 'Spinner'
export const order = 55

/** The sizes of Spinner; the screenshots stop its turning (animations: disabled in Playwright). */
export function Samples() {
  return (
    <div className={shared.row}>
      <span className={shared.label}>16, 20</span>
      <Spinner label="読み込み中" size={16} />
      <Spinner label="読み込み中" />
    </div>
  )
}
