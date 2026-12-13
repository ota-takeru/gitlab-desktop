import { Field as BaseField } from '@base-ui/react/field'
import { useCallback, useLayoutEffect, useMemo, useState, type ComponentPropsWithRef, type ReactNode } from 'react'
import styles from './Field.module.css'
import { FieldContext, useField, type FrameParts } from './fieldParts'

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
 *
 * The control draws its frame inside the Field with a FieldOutline, the frame's line. The label sits inside the
 * frame while the control is empty and has no focus, and on the line, in a gap of it, once Base UI marks the root
 * with data-filled or data-focused. A control outside a Field makes a Field of its own.
 */

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

const sameFrame = (a: FrameParts, b: FrameParts) => a.fill === b.fill && a.block === b.block && a.pinned === b.pinned && a.disabled === b.disabled

export interface FieldProps {
  /** Marks the control as wrong; a FieldError shows only then. */
  invalid?: boolean
  disabled?: boolean
  /** For layout only. */
  className?: string
  children: ReactNode
}

export function Field({ invalid = false, disabled = false, className, children }: FieldProps) {
  const [label, setLabel] = useState<ReactNode>()
  const [frame, setFrameState] = useState<FrameParts>({})
  const setFrame = useCallback((next: FrameParts) => setFrameState((current) => sameFrame(current, next) ? current : next), [])
  const value = useMemo(() => ({ invalid, disabled, label, setLabel, setFrame }), [invalid, disabled, label, setFrame])
  const names = join(styles.root, frame.block && styles.block, frame.fill && styles.fill, label !== undefined && styles.labelled, frame.pinned && styles.pinned, className)
  return (
    <FieldContext.Provider value={value}>
      <BaseField.Root className={names} disabled={frame.disabled ?? disabled} invalid={invalid}>{children}</BaseField.Root>
    </FieldContext.Provider>
  )
}

type LabelProps = Omit<ComponentPropsWithRef<'label'>, 'children' | 'className' | 'color' | 'style'>

export interface FieldLabelProps extends LabelProps {
  /** Read by assistive technology only: the control keeps its name, and the frame shows no label. */
  visuallyHidden?: boolean
  /**
   * The control's name when the shown text needs the context around it, such as 「MRの更新日（開始）」 for 「開始」. It
   * is read in place of the shown text, so it should contain that text.
   */
  accessibleName?: string
  children: ReactNode
}

/** The control's name: Base UI's Field.Label, which the control points at with aria-labelledby. */
export function FieldLabel({ visuallyHidden, accessibleName, children, ...props }: FieldLabelProps) {
  const setLabel = useField()?.setLabel
  useLayoutEffect(() => {
    if (!setLabel || visuallyHidden) return
    setLabel(children)
    return () => setLabel(undefined)
  }, [setLabel, children, visuallyHidden])
  return (
    <BaseField.Label {...props} className={visuallyHidden ? styles.hiddenLabel : styles.label}>
      {accessibleName === undefined ? children : <><span aria-hidden>{children}</span><span className={styles.hiddenLabel}>{accessibleName}</span></>}
    </BaseField.Label>
  )
}

/** The explanation under the control. */
export function FieldDescription({ children }: { children: ReactNode }) {
  return <BaseField.Description className={styles.helper}>{children}</BaseField.Description>
}

/** What is wrong, under the control; shown only while the Field is `invalid`. */
export function FieldError({ children }: { children: ReactNode }) {
  if (!useField()?.invalid) return null
  return <BaseField.Error className={styles.helper} match>{children}</BaseField.Error>
}

/** A control's place in a Field: the Field around it, or else a Field of its own that takes the control's className. */
export function InField({ className, children }: { className?: string; children: ReactNode }) {
  return useField() ? children : <Field className={className}>{children}</Field>
}
