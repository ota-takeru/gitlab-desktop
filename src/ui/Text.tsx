import { createElement, memo, type ComponentPropsWithRef, type ReactNode } from 'react'
import { textClass, type TextLook, type TextOptions } from './textClass'

/*
 * The text roles (docs/base-ui-target-api.md, Text roles; D2 of docs/base-ui-migration.md): text is named by what
 * it is on the screen, not by a type scale. Each role sets its type (textClass.ts) and a default element and colour.
 * `as` keeps the element a screen needs (a heading level, a <span> in a line); `className` only places the text.
 * Each role is wrapped in `memo`: a role with the same props does not render again with its parent (docs/performance.md).
 */

type TextElement = 'p' | 'span' | 'div' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'dt' | 'dd' | 'li' | 'label' | 'strong' | 'legend' | 'figcaption'

type NativeProps = Omit<ComponentPropsWithRef<'p'>, 'color' | 'style'>

export interface TextProps extends NativeProps, Omit<TextOptions, 'tone'> {
  /** The element; each role has its own default. */
  as?: TextElement
  tone?: TextOptions['tone']
  /** With `as="label"`, the control it names. */
  htmlFor?: string
  children?: ReactNode
}

function render(look: TextLook | undefined, defaults: { as: TextElement; tone?: TextOptions['tone'] }, { as, tone = defaults.tone, weight, mono, truncate, lines, wrap, line, className, children, ...props }: TextProps) {
  const names = [textClass(look, { tone, weight, mono, truncate, lines, wrap, line }), className].filter(Boolean).join(' ')
  return createElement(as ?? defaults.as, { className: names, ...props }, children)
}

/** The heading of a pane or a screen. */
export const PaneTitle = memo(function PaneTitle(props: TextProps) {
  return render('paneTitle', { as: 'h1' }, props)
})

export interface SectionHeadingProps extends TextProps {
  /** 2 is a section of a pane, 3 a section inside it, a size smaller. */
  level?: 2 | 3
}

/** The heading of a section. */
export const SectionHeading = memo(function SectionHeading({ level = 2, ...props }: SectionHeadingProps) {
  return render(level === 3 ? 'sectionSubheading' : 'sectionHeading', { as: level === 3 ? 'h3' : 'h2' }, props)
})

/** A small capitalised heading over a group in a list or a panel. Muted. */
export const GroupLabel = memo(function GroupLabel(props: TextProps) {
  return render('groupLabel', { as: 'span', tone: 'muted' }, props)
})

export interface ItemTitleProps extends TextProps {
  /** `md` is the title of a list row (15 px); `lead` the title over a lead-sized text (14 px); `sm` a small title (13 px). */
  size?: 'sm' | 'lead' | 'md'
}

/** The title of a row or a card. */
export const ItemTitle = memo(function ItemTitle({ size = 'md', weight, ...props }: ItemTitleProps) {
  if (size === 'md') return render('itemTitle', { as: 'p' }, { weight, ...props })
  return render(size === 'lead' ? 'lead' : 'body', { as: 'p' }, { weight: weight ?? 'bold', ...props })
})

/** The body text of a dialog or a panel. */
export const Body = memo(function Body(props: TextProps) {
  return render('body', { as: 'p' }, props)
})

/** The opening text of a screen, a size above the body. Muted. */
export const Lead = memo(function Lead(props: TextProps) {
  return render('lead', { as: 'p', tone: 'muted' }, props)
})

export interface SizedTextProps extends TextProps {
  /** `sm` is the size of a row's metadata (12 px), `md` the body's (13 px). */
  size?: 'sm' | 'md'
}

/** An explanation under a section or a field. Muted. */
export const Hint = memo(function Hint({ size = 'sm', ...props }: SizedTextProps) {
  return render(size === 'md' ? 'body' : 'meta', { as: 'p', tone: 'muted' }, props)
})

/** The metadata of a row: a path, a ref, a count, a relative time. Muted. */
export const Meta = memo(function Meta(props: TextProps) {
  return render('meta', { as: 'span', tone: 'muted' }, props)
})

/** What a list or a panel is doing or found: loading, no match, a failure. Muted. Give it its role (status, note). */
export const StatusText = memo(function StatusText({ size = 'md', ...props }: SizedTextProps) {
  return render(size === 'md' ? 'body' : 'meta', { as: 'p', tone: 'muted' }, props)
})

/** The term of a definition list. Muted. */
export const TermLabel = memo(function TermLabel(props: TextProps) {
  return render('meta', { as: 'dt', tone: 'muted' }, props)
})

/** The value of a definition list. */
export const TermValue = memo(function TermValue(props: TextProps) {
  return render('body', { as: 'dd' }, props)
})

export interface CodeProps extends TextProps {
  /** `inherit` (the default) keeps the size of the text around it; `md` is the size of a code view. */
  size?: 'inherit' | 'md'
}

/** A fragment of code, in the code font. */
export const Code = memo(function Code({ size = 'inherit', ...props }: CodeProps) {
  return size === 'md' ? render('code', { as: 'span' }, props) : render(undefined, { as: 'span' }, { ...props, mono: true })
})

/** A count drawn over an icon. */
export const IconCount = memo(function IconCount(props: TextProps) {
  return render('iconCount', { as: 'span' }, props)
})

/** The text of the mock screens (src/components/mock), at the lead size. */
export const MockText = memo(function MockText(props: TextProps) {
  return render('lead', { as: 'span' }, props)
})
