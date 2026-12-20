import { Button } from '../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../ui/Dialog'
import { Fragment, memo } from 'react'

import { Kbd } from '../components/Pane'
import { shortcutGroups } from '../app/commands/shortcuts'
import { useT } from '../i18n/useT'
import { GroupLabel, Meta, TermValue } from '../ui/Text'
import styles from './KeyboardShortcutsDialog.module.css'

/** Every keyboard shortcut of the client in one place; `?` opens it outside text input. */
/** Memoized: the closed dialog would otherwise build its whole list again on every navigation. */
export const KeyboardShortcutsDialog = memo(function KeyboardShortcutsDialog({ onClose, open }: { onClose: () => void; open: boolean }) {
  const t = useT()
  return (
    <Dialog width="xs" onOpenChange={onClose} open={open}>
      <DialogTitle>{t('shortcuts.title')}</DialogTitle>
      <DialogBody dividers>
        {shortcutGroups.map((group) => (
          <section className={styles.group} key={group.title}>
            <GroupLabel as="h3" className={styles.groupTitle}>{t(group.title)}</GroupLabel>
            <dl className={styles.list}>
              {group.items.map((item) => (
                <Fragment key={item.label}>
                  <dt className={styles.keys}>
                    {item.keys.map((combination, index) => (
                      <Fragment key={combination.join('+')}>
                        {index > 0 ? <Meta>/</Meta> : null}
                        {combination.map((key, keyIndex) => (
                          <Fragment key={key}>
                            {keyIndex > 0 ? <Meta>+</Meta> : null}
                            <Kbd>{key}</Kbd>
                          </Fragment>
                        ))}
                      </Fragment>
                    ))}
                  </dt>
                  <TermValue className={styles.label}>{t(item.label)}</TermValue>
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
