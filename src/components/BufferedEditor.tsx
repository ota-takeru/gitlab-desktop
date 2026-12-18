import type { ComponentProps } from 'react'
import { TextArea } from '../ui/TextArea'
import { MarkdownEditor } from './MarkdownEditor'

type Props = ({ plain?: false } & ComponentProps<typeof MarkdownEditor>)
  | ({ plain: true; onChange: (value: string) => void } & Pick<ComponentProps<typeof TextArea>, 'value' | 'minRows' | 'placeholder' | 'disabled'>)

export function BufferedEditor(props: Props) {
  if (props.plain) {
    const { onChange, value, placeholder, minRows, disabled } = props
    return <TextArea disabled={disabled} value={value} minRows={minRows} placeholder={placeholder} onChange={event => onChange(event.target.value)} />
  }
  return <MarkdownEditor {...props} />
}
