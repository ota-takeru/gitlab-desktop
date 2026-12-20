import { Field as BaseField } from '@base-ui/react/field'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import styles from './Field.module.css'
import { VisuallyHidden } from './Surface'

/*
 * A field put together from its parts (docs/base-ui-target-api.md, Field): Base UI's Field.Root around a
 * FieldLabel, one control (an Input, TextArea, Select or Combobox) and a FieldDescription or FieldError.
 *
 *   <Field invalid={wrong}>
 *     <FieldLabel>GitLab URL</FieldLabel>
 *     <Input value={url} onValueChange={setUrl} />
 *     <FieldDescription>https:// から始まる URL</FieldDescription>
 *     <FieldError>URL を入力してください</FieldError>
 *   </Field>
 */

export interface FieldProps {
  /** Marks the control as wrong; a FieldError shows only then. */
  invalid?: boolean
  disabled?: boolean
  /** For layout only. */
  className?: string
  children: ReactNode
}

export function Field({ invalid = false, disabled = false, className, children }: FieldProps) {
  return (
    <BaseField.Root className={[styles.root, className].filter(Boolean).join(' ')} data-tone={invalid ? 'danger' : undefined} disabled={disabled} invalid={invalid}>
      {children}
    </BaseField.Root>
  )
}

type LabelProps = Omit<ComponentPropsWithRef<'label'>, 'children' | 'className' | 'color' | 'style'>

export interface FieldLabelProps extends LabelProps {
  /**
   * The control's name when the shown text needs the context around it, such as 「MRの更新日（開始）」 for 「開始」. It
   * is read in place of the shown text, so it should contain that text.
   */
  accessibleName?: string
  children: ReactNode
}

/** The control's name: Base UI's Field.Label, which the control points at with aria-labelledby. */
export function FieldLabel({ accessibleName, children, ...props }: FieldLabelProps) {
  return (
    <BaseField.Label {...props} className={styles.label}>
      {accessibleName === undefined ? children : <><span aria-hidden>{children}</span><VisuallyHidden>{accessibleName}</VisuallyHidden></>}
    </BaseField.Label>
  )
}

/** The explanation under the control. */
export function FieldDescription({ children }: { children: ReactNode }) {
  return <BaseField.Description className={styles.helper}>{children}</BaseField.Description>
}

/** What is wrong, under the control; shown only while the Field is `invalid`. */
export function FieldError({ children }: { children: ReactNode }) {
  return (
    <BaseField.Validity>
      {({ validity }) => validity.valid === false ? <BaseField.Error className={styles.helper} match>{children}</BaseField.Error> : null}
    </BaseField.Validity>
  )
}
