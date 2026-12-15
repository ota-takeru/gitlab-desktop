import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import type { Logger } from 'babel-plugin-react-compiler'
import ts from 'typescript'

// A manual memoization error can precede the opt-out event. Check the directive
// on the function itself so another failure in the same file still stops CI.
function optedOut(filename: string, line: number) {
  const source = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest)
  return source.statements.some((node) => {
    if (!ts.isFunctionDeclaration(node) || !node.body) return false
    if (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 !== line) return false
    const first = node.body.statements[0]
    return first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'use no memo'
  })
}

export function reactCompilerCheck() {
  const failures = new Set<string>()
  const skipped = new Set<string>()
  let compiled = 0
  const logger: Logger = {
    logEvent(filename, event) {
      if (event.kind === 'CompileSuccess') compiled++
      if (event.kind !== 'CompileSkip' && event.kind !== 'CompileError' && event.kind !== 'PipelineError') return
      const line = event.fnLoc?.start.line
      const location = `${filename ? relative(process.cwd(), filename) : 'unknown'}:${line ?? '?'}`
      if (event.kind !== 'PipelineError' && filename && line && optedOut(filename, line)) {
        skipped.add(location)
        return
      }
      const reason = event.kind === 'CompileSkip' ? event.reason : event.kind === 'PipelineError' ? event.data : event.detail.reason
      failures.add(`${location} ${event.kind}: ${reason}`)
    },
  }
  function verify() {
    if (failures.size) throw new Error(`React Compiler skipped optimizations:\n${[...failures].join('\n')}`)
    if (!compiled) throw new Error('React Compiler did not compile any functions')
    return `React Compiler: ${compiled} compiled, ${skipped.size} explicit opt-outs`
  }
  return { logger, verify }
}
