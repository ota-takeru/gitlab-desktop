import { Breadcrumbs } from '../../ui/Breadcrumbs'
import { TextLink } from '../../ui/TextLink'
import shared from './samples.module.css'

export const id = 'breadcrumbs'
export const title = 'Breadcrumbs'
export const order = 70

/** A short path and a long one whose middle steps fold into the button that shows them. */
export function Samples() {
  const steps = ['desktop-client', 'src', 'features', 'mergeRequests', 'diff']
  return (
    <div>
      <div className={shared.row}>
        <span className={shared.label}>short</span>
        <Breadcrumbs label="場所（サンプル）">
          <TextLink onClick={() => undefined}>desktop-client</TextLink>
          <TextLink onClick={() => undefined}>src</TextLink>
          <span>App.tsx</span>
        </Breadcrumbs>
      </div>
      <div className={shared.row}>
        <span className={shared.label}>maxItems 3</span>
        <Breadcrumbs label="折りたたんだ場所（サンプル）" maxItems={3}>
          {steps.map((step) => <TextLink key={step} onClick={() => undefined}>{step}</TextLink>)}
          <span>DiffViewer.tsx</span>
        </Breadcrumbs>
      </div>
    </div>
  )
}
