import { Button } from '../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../ui/Dialog'
import { Fragment, memo } from 'react'

import { Kbd } from '../components/Pane'
import type { MessageKey } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import text from './mergeRequests/text.module.css'
import styles from './KeyboardShortcutsDialog.module.css'

const shortcutGroups: Array<{ title: MessageKey; items: Array<{ keys: string[][]; label: MessageKey }> }> = [
  {
    items: [
      { keys: [['J'], ['K']], label: 'shortcuts.list.nextPrevious' },
      { keys: [['↑'], ['↓']], label: 'shortcuts.list.moveRow' },
      { keys: [['Enter']], label: 'shortcuts.list.open' },
      { keys: [['Space']], label: 'shortcuts.list.preview' },
      { keys: [['/']], label: 'shortcuts.list.filter' },
      { keys: [['Ctrl', 'K']], label: 'shortcuts.list.searchAll' },
      { keys: [['Ctrl', 'O']], label: 'shortcuts.list.openUrl' },
      { keys: [['Esc']], label: 'shortcuts.list.back' },
      { keys: [['Alt', '←'], ['Alt', '→']], label: 'shortcuts.list.history' },
      { keys: [['Alt', '↑'], ['Alt', '↓']], label: 'shortcuts.list.reorderTabs' },
    ],
    title: 'shortcuts.list.title',
  },
  {
    items: [
      { keys: [['N'], ['P']], label: 'shortcuts.review.nextThread' },
      { keys: [['D']], label: 'shortcuts.review.description' },
      { keys: [[']'], ['[']], label: 'shortcuts.review.nextFile' },
      { keys: [['Shift', '↑'], ['Shift', '↓']], label: 'shortcuts.review.selectLines' },
      { keys: [['Ctrl', 'Enter']], label: 'shortcuts.review.addToReview' },
      { keys: [['Ctrl', 'Shift', 'Enter']], label: 'shortcuts.review.postNow' },
    ],
    title: 'shortcuts.review.title',
  },
  {
    items: [{ keys: [['?']], label: 'shortcuts.help.show' }],
    title: 'shortcuts.help.title',
  },
]

/** Every keyboard shortcut of the client in one place; `?` opens it outside text input. */
/** Memoized: the closed dialog would otherwise build its whole list again on every navigation. */
export const KeyboardShortcutsDialog = memo(function KeyboardShortcutsDialog({ onClose, open }: { onClose: () => void; open: boolean }) {
  const t = useT()
  return (
    <Dialog size="xs" onOpenChange={onClose} open={open}>
      <DialogTitle>{t('shortcuts.title')}</DialogTitle>
      <DialogBody dividers>
        {shortcutGroups.map((group) => (
          <section className={styles.group} key={group.title}>
            <h3 className={`${text.overline} ${text.muted} ${styles.groupTitle}`}>{t(group.title)}</h3>
            <dl className={styles.list}>
              {group.items.map((item) => (
                <Fragment key={item.label}>
                  <dt className={styles.keys}>
                    {item.keys.map((combination, index) => (
                      <Fragment key={combination.join('+')}>
                        {index > 0 ? <span className={`${text.caption} ${text.muted}`}>/</span> : null}
                        {combination.map((key, keyIndex) => (
                          <Fragment key={key}>
                            {keyIndex > 0 ? <span className={`${text.caption} ${text.muted}`}>+</span> : null}
                            <Kbd>{key}</Kbd>
                          </Fragment>
                        ))}
                      </Fragment>
                    ))}
                  </dt>
                  <dd className={`${text.body2} ${styles.label}`}>{t(item.label)}</dd>
                </Fragment>
              ))}
            </dl>
          </section>
        ))}
      </DialogBody>
      <DialogActions>
        <Button onClick={onClose}>{t('shortcuts.close')}</Button>
      </DialogActions>
    </Dialog>
  )
})
