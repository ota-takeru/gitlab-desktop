import type { InlineCode } from 'mdast'
import type { Extension as FromMarkdownExtension } from 'mdast-util-from-markdown'
import type { Code, Construct, Extension, State, Tokenizer } from 'micromark-util-types'
import type { Processor } from 'unified'

declare module 'micromark-util-types' {
  interface TokenTypeMap { gitLabMath: 'gitLabMath'; gitLabMathFence: 'gitLabMathFence'; gitLabMathText: 'gitLabMathText' }
}
declare module 'mdast' {
  interface GitLabMath { data?: InlineCode['data']; position?: InlineCode['position']; type: 'gitLabMath'; value: string }
  interface PhrasingContentMap { gitLabMath: GitLabMath }
  interface RootContentMap { gitLabMath: GitLabMath }
}

const DOLLAR = 36
const BACKQUOTE = 96
const BACKSLASH = 92
/** Line endings are below -2 and tabs at -2 and -1. */
const isSpace = (code: Code) => code === null || code < 0 || code === 32
const isDigit = (code: Code) => code !== null && code >= 48 && code <= 57

/**
 * Math between single dollar signs (`$a^2$`), or double ones for math on a line of its own, by the rules of GitLab's
 * parser (comrak's `scan_to_closing_dollar`): no space inside the single signs and no digit after the closing one, so
 * `$100 と $200` stays text. What is between them is not Markdown. `` $`a^2`$ `` is read in markdownGitLab.ts.
 */
const tokenize: Tokenizer = function (effects, ok, nok) {
  let fence = 0
  let closing = 0
  let previous: Code = null
  const opening: State = (code) => {
    if (code === DOLLAR) {
      effects.consume(code)
      fence += 1
      return opening
    }
    if (fence > 2 || code === null || (fence === 1 && (code === BACKQUOTE || isSpace(code)))) return nok(code)
    effects.exit('gitLabMathFence')
    return between(code)
  }
  const between: State = (code) => {
    if (code === null) return nok(code)
    if (code < -2) {
      effects.enter('lineEnding')
      effects.consume(code)
      effects.exit('lineEnding')
      previous = code
      return between
    }
    if (code === DOLLAR && !(fence === 1 && previous === BACKSLASH)) {
      if (fence === 1 && isSpace(previous)) return nok(code)
      closing = 0
      effects.enter('gitLabMathFence')
      return end(code)
    }
    effects.enter('gitLabMathText')
    return text(code)
  }
  const text: State = (code) => {
    if (code === null || code < -2 || (code === DOLLAR && !(fence === 1 && previous === BACKSLASH))) {
      effects.exit('gitLabMathText')
      return between(code)
    }
    previous = code
    effects.consume(code)
    return text
  }
  const end: State = (code) => {
    if (code === DOLLAR && closing < fence) {
      effects.consume(code)
      closing += 1
      return end
    }
    if (fence === 1 && isDigit(code)) return nok(code)
    const token = effects.exit('gitLabMathFence')
    if (closing === fence) {
      effects.exit('gitLabMath')
      return ok(code)
    }
    token.type = 'gitLabMathText'
    previous = DOLLAR
    return between(code)
  }
  return (code) => {
    effects.enter('gitLabMath')
    effects.enter('gitLabMathFence')
    return opening(code)
  }
}

const math: Construct = { name: 'gitLabMath', previous: (code) => code !== DOLLAR, tokenize }

/** The math as inline code that MarkdownBody typesets. */
const fromMarkdown: FromMarkdownExtension = {
  enter: {
    gitLabMath(token) {
      this.enter({ type: 'gitLabMath', value: '' }, token)
      this.buffer()
    },
  },
  exit: {
    gitLabMath(token) {
      const written = this.resume()
      const display = this.sliceSerialize(token).startsWith('$$')
      const node = this.stack[this.stack.length - 1] as { data?: InlineCode['data']; type: string; value: string }
      node.value = display ? written : written.replace(/\r?\n|\r/gu, ' ')
      node.data = { hChildren: [{ type: 'text', value: node.value }], hName: 'code', hProperties: { dataMath: display ? 'display' : 'inline' } }
      this.exit(token)
    },
    gitLabMathText(token) {
      // As `data` does for text: the characters go to the buffer.
      this.config.enter.data.call(this, token)
      this.config.exit.data.call(this, token)
    },
  },
}

export function remarkGitLabMath(this: Processor) {
  const data = this.data() as { fromMarkdownExtensions?: FromMarkdownExtension[]; micromarkExtensions?: Extension[] }
  ;(data.micromarkExtensions ??= []).push({ text: { [DOLLAR]: math } })
  ;(data.fromMarkdownExtensions ??= []).push(fromMarkdown)
}
