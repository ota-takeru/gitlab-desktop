import { useState, type RefObject } from 'react'

import { useT } from '../i18n/useT'
import { Button } from '../ui/Button'
import { Field, FieldError, FieldLabel } from '../ui/Field'
import { Input } from '../ui/Input'
import type { VirtualElement } from '../ui/overlayPlace'
import { Popover, PopoverPopup } from '../ui/Popover'
import styles from './LinkPopover.module.css'

/** Asks for the address of a link, next to the text it is for. `anchor` is that place, or null while it is closed. */
export function LinkPopover({ anchor, initialUrl, onClose, onSubmit, returnFocus }: {
  anchor: VirtualElement | null
  initialUrl: string
  onClose: () => void
  /** Returns false for an address that cannot be a link. */
  onSubmit: (url: string) => boolean
  returnFocus: RefObject<HTMLElement | null>
}) {
  const t = useT()
  const open = anchor !== null
  return (
    <Popover onOpenChange={(next) => { if (!next) onClose() }} open={open} returnFocus={returnFocus}>
      <PopoverPopup anchor={anchor} className={styles.popup} label={t('common.richMarkdown.linkAdd')} sideOffset={4}>
        {/* Mounted only while open, so each link starts with its own address. */}
        {open ? <LinkForm initialUrl={initialUrl} onSubmit={onSubmit} /> : null}
      </PopoverPopup>
    </Popover>
  )
}

function LinkForm({ initialUrl, onSubmit }: { initialUrl: string; onSubmit: (url: string) => boolean }) {
  const t = useT()
  const [url, setUrl] = useState(initialUrl)
  const [refused, setRefused] = useState(false)
  const address = url.trim()
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        // The editor can stand in a form of its own, which a popup in it submits too.
        event.stopPropagation()
        if (address && !onSubmit(address)) setRefused(true)
      }}
    >
      <Field invalid={refused}>
        <FieldLabel>{t('common.richMarkdown.linkPrompt')}</FieldLabel>
        <Input autoFocus onValueChange={(next) => { setUrl(next); setRefused(false) }} placeholder="https://" spellCheck={false} value={url} />
        <FieldError>{t('common.richMarkdown.linkRefused')}</FieldError>
      </Field>
      <Button className={styles.submit} disabled={!address} type="submit" variant="solid">{t('common.richMarkdown.linkAdd')}</Button>
    </form>
  )
}
