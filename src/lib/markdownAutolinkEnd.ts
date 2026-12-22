// The token types of a bare URL.
import type {} from 'micromark-extension-gfm-autolink-literal'
import type { Code, Construct, Extension, State, TokenizeContext, Tokenizer } from 'micromark-util-types'
import type { Processor } from 'unified'

/**
 * Where a bare URL ends besides white space and `<`: a backquote, which starts code, and the punctuation of Japanese
 * and Chinese text, which follows a URL without a space, as in `https://gitlab.example/a/b（Draft、…）`. Letters stay
 * in the URL, as a wiki page's address can have them.
 */
const URL_END = /[`\u3001-\u3003\u3008-\u3011\u3014-\u301f\u30fb\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]/u
/** ASCII punctuation that GFM leaves out of the link where it ends the URL; `)` too when the URL did not open it. */
const TRAILING = /[!"'*,.:;?_~]/u

const matches = (pattern: RegExp, code: Code) => code !== null && code > 0 && pattern.test(String.fromCharCode(code))
const LESS_THAN = 60
const OPEN = 40
const CLOSE = 41

/** Inside the text of a link or an image, where GFM links nothing. */
const insideLabel = ({ events }: TokenizeContext) =>
  events.some(([, token]) => (token.type === 'labelLink' || token.type === 'labelImage') && !token._balanced)

/** Punctuation up to the end of the URL, which is not part of the link. */
const trail: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    const inside: State = (code) => {
      if (matches(URL_END, code)) return ok(code)
      if (code !== CLOSE && !matches(TRAILING, code)) return nok(code)
      effects.consume(code)
      return inside
    }
    return inside
  },
}

/** Reads `http://` or `https://` up to one of `URL_END`; a URL that ends otherwise is left to GFM's own rule. */
const tokenize: Tokenizer = function (effects, ok, nok) {
  let prefix = ''
  let open = 0
  const protocol: State = (code) => {
    if (code === null || code < 0) return nok(code)
    prefix += String.fromCharCode(code).toLowerCase()
    if (!'https://'.startsWith(prefix) && !'http://'.startsWith(prefix)) return nok(code)
    effects.consume(code)
    return prefix.endsWith('//') ? host : protocol
  }
  const host: State = (code) => code !== null && code > 0 && /[\p{L}\p{N}[]/u.test(String.fromCharCode(code)) ? inside(code) : nok(code)
  const inside: State = (code) => {
    if (matches(URL_END, code)) return end(code)
    if (code === null || code < 0 || code === LESS_THAN || matches(/\s/u, code)) return nok(code)
    if (matches(TRAILING, code) || (code === CLOSE && open === 0)) return effects.check(trail, end, more)(code)
    return more(code)
  }
  const more: State = (code) => {
    if (code === OPEN) open += 1
    if (code === CLOSE && open > 0) open -= 1
    effects.consume(code)
    return inside
  }
  const end: State = (code) => {
    effects.exit('literalAutolinkHttp')
    effects.exit('literalAutolink')
    return ok(code)
  }
  return (code) => {
    if (insideLabel(this)) return nok(code)
    effects.enter('literalAutolink')
    effects.enter('literalAutolinkHttp')
    return protocol(code)
  }
}

const autolink: Construct = {
  name: 'autolinkBeforePunctuation',
  previous: (code) => !matches(/[a-z]/iu, code),
  tokenize,
}

/**
 * Ends a bare URL before a backquote or full-width punctuation. GFM, and GitLab's own page, take everything up to the
 * next space into the link, so the link opens nothing and the code after it is lost. Goes after `remarkGfm`, whose
 * rule for a bare URL it comes before.
 */
export function remarkAutolinkEnd(this: Processor) {
  const data = this.data() as { micromarkExtensions?: Extension[] }
  // By the character it starts with: `H` or `h`.
  ;(data.micromarkExtensions ??= []).push({ text: { 72: autolink, 104: autolink } })
}
