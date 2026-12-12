import { TextLink } from '../ui/TextLink'

import { translate } from '../i18n/i18n'
import type { CloseItem, UnsentTarget } from '../lib/windowSafety'
import { Body, Meta } from '../ui/Text'
import styles from './withItems.module.css'

/**
 * The places with unsent work under the question: the screen on one line, what in it is not sent below it.
 * With `onOpen`, each screen is a link that goes there.
 */
export function withItems(message: string | undefined, items: CloseItem[] | undefined, onOpen?: (target: UnsentTarget) => void) {
  if (!items?.length) return message
  return <>
    {message}
    <ul aria-label={translate('common.closeProtection.unsentScreens')} className={styles.items}>
      {items.map(({ detail, name, target }) => <li key={name}>
        {onOpen && target
          ? <Body as="div"><TextLink truncate onClick={() => onOpen(target)} title={name}>{name}</TextLink></Body>
          : <Body title={name} truncate>{name}</Body>}
        {detail ? <Meta as="div">{detail}</Meta> : null}
      </li>)}
    </ul>
  </>
}
