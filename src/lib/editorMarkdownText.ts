import type { JSONContent } from '@tiptap/core'
import type { Paragraph } from 'mdast'

import { markdownParser } from './markdownParser'

/**
 * The characters `@tiptap/markdown` escapes wherever they stand, and the private-use characters that stand in for the
 * ones that mean nothing where they are. It writes those as they are, and `plainCharacters` turns them back.
 */
const ESCAPED = '\\`*_[]~&<>'
const STAND_IN = 0xf8a0
const standIns = (text: string) => text.replace(/[\\`*_[\]~&<>]/gu, (character) => String.fromCharCode(STAND_IN + ESCAPED.indexOf(character)))
const STAND_INS = new RegExp(`[${String.fromCharCode(STAND_IN)}-${String.fromCharCode(STAND_IN + ESCAPED.length - 1)}]`, 'gu')

/** Markdown written from `asWritten`, with the characters it kept from being escaped. */
export function plainCharacters(markdown: string): string {
  return markdown.replace(STAND_INS, (character) => ESCAPED[character.charCodeAt(0) - STAND_IN])
}

/**
 * The document to write as Markdown so that it keeps what was typed. A backslash before a character that means nothing
 * there is not only noise in the Markdown input: GitLab shows `\~label` as text instead of linking the label, and takes
 * `\_` as part of a URL. Left out are blank lines between blocks, which GitLab does not show either; TipTap would write
 * them as `&nbsp;` paragraphs.
 */
export function asWritten(node: JSONContent): JSONContent {
  if (!node.content || node.type === 'codeBlock') return node
  if (node.content.some((child) => child.type === 'text')) return { ...node, content: textAsWritten(node.content) }
  const content = node.content.filter((child, index) => !(child.type === 'paragraph' && !child.content?.length && (index > 0 || node.type === 'doc' || node.type === 'blockquote')))
  return { ...node, content: (content.length ? content : node.content.slice(0, 1)).map(asWritten) }
}

function textAsWritten(content: JSONContent[]): JSONContent[] {
  // A tilde next to the `~~` of a struck-through text would lengthen it.
  const struck = content.some((child) => child.marks?.some((mark) => mark.type === 'strike'))
  const tildes = struck ? 0 : content.map((child) => child.text ?? '').join('').split('~').length - 1
  return content.map((child, index) => {
    if (child.type !== 'text' || !child.text || child.marks?.some((mark) => mark.type === 'code')) return child
    const link = child.marks?.find((mark) => mark.type === 'link')
    const url = link && linkAsWritten(child.text, link.attrs, content[index - 1], content[index + 1])
    if (url) return { ...child, marks: child.marks?.filter((mark) => mark !== link), text: standIns(url) }
    // Text right after a URL can become part of it, so there it is written with every escape, which ends the URL.
    if (/(?:https?:\/\/|www\.)\S*$/iu.test(content[index - 1]?.text ?? '')) return child
    // `a**~b**`: a tilde first in a format that starts inside a word decides whether the format starts there.
    const kept = child.marks?.length && child.text.startsWith('~') && /\S$/u.test(content[index - 1]?.text ?? '') ? 1 : 0
    return { ...child, text: child.text.slice(0, kept) + withoutNeedlessEscapes(child.text.slice(kept), tildes) }
  })
}

/** A URL whose link shows the URL itself, as GitLab links it without link syntax; undefined when it needs that. */
function linkAsWritten(text: string, attrs: Record<string, unknown> | undefined, before: JSONContent | undefined, after: JSONContent | undefined): string | undefined {
  if (attrs?.title || before?.marks?.some((mark) => mark.type === 'link') || after?.marks?.some((mark) => mark.type === 'link')) return undefined
  const linksItself = (written: string) => {
    const paragraph = markdownParser.parse(written).children[0] as Paragraph | undefined
    const link = paragraph?.type === 'paragraph' && paragraph.children.length === 1 ? paragraph.children[0] : undefined
    return link?.type === 'link' && link.url === attrs?.href && link.children.length === 1 && link.children[0].type === 'text' && link.children[0].value === text
  }
  // Text right next to it could become part of the URL.
  const alone = (!before || before.type === 'hardBreak' || /\s$/u.test(before.text ?? '')) && (!after || after.type === 'hardBreak' || /^\s/u.test(after.text ?? ''))
  if (alone && linksItself(text)) return text
  return linksItself(`<${text}>`) ? `<${text}>` : undefined
}

/** A URL GitLab links by itself, up to the punctuation that is not part of it. */
const BARE_URL = /(?:(?<![A-Za-z0-9])https?:\/\/|(?<![^\s(])www\.)[^\s<]*[^\s<?!.,:*_~'"\]]/giu

/**
 * `text` with stand-ins for the characters that need no escape where they are. Only cases that cannot become Markdown
 * together with the text around them count; anything else stays escaped, which GitLab shows as the same text.
 */
function withoutNeedlessEscapes(text: string, tildes: number): string {
  let written = ''
  let at = 0
  for (const url of text.matchAll(BARE_URL)) {
    written += outsideUrls(text.slice(at, url.index), tildes) + standIns(url[0])
    at = url.index + url[0].length
  }
  return written + outsideUrls(text.slice(at), tildes)
}

/** `tildes` is how many the block has, 0 when none may be left as it is. */
function outsideUrls(text: string, tildes: number): string {
  const plain = text
    // A backslash escapes only punctuation, and at the end of a line it breaks the line.
    .replace(/\\(?=[^\s!-/:-@[-`{-~])/gu, standIns)
    // An underscore inside a word starts and ends nothing: `snake_case`.
    .replace(/(?<=[A-Za-z0-9])_+(?=[A-Za-z0-9])/gu, standIns)
    // One that ends a username or an address could only end emphasis, and what could start it is escaped.
    .replace(/(?<=@[A-Za-z0-9][\w.-]*)_+/gu, standIns)
    // Character references need their semicolon, and tags a letter, `/`, `!` or `?`.
    .replace(/&(?!#?[A-Za-z0-9]+;|$)/gu, standIns)
    .replace(/<(?![A-Za-z/!?]|$)/gu, standIns)
    // A quote starts only at the start of a line, where text of other formats may come before this text.
    .replace(/(?<=\S[^\n]*)>/gu, standIns)
  // `~label` after a space can start a strikethrough but not end one, and every tilde that could end it is escaped.
  return tildes ? plain.replace(tildes === 1 ? /~(?!$)/gu : /(?<![^\s([])~(?=[\p{L}\p{N}_"])/gu, standIns) : plain
}
