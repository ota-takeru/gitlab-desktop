import { countDiffLines, ignoreWhitespace, parseDiff, splitFileLines } from './diffParser'

describe('parseDiff', () => {
  it('keeps header-looking additions and deletions inside a hunk', () => {
    const parsed = parseDiff([
      'diff --git a/src/変更.ts b/src/変更.ts',
      '--- a/src/変更.ts',
      '+++ b/src/変更.ts',
      '@@ -1,3 +1,5 @@ 関数',
      ' context',
      '-old',
      '+++ generated.ts',
      '+日本語',
      ' context after',
      '+末尾',
      '\\ No newline at end of file',
      '@@ -10,1 +12,1 @@ second hunk',
      '-old second',
      '+new second',
      '',
    ].join('\n'), 'src/変更.ts', 'src/変更.ts')

    expect(parsed.status).toBe('valid')
    expect(parsed.lines.map((line) => [line.kind, line.prefix, line.text])).toEqual([
      ['context', ' ', 'context'],
      ['remove', '-', 'old'],
      ['add', '+', '++ generated.ts'],
      ['add', '+', '日本語'],
      ['context', ' ', 'context after'],
      ['add', '+', '末尾'],
      ['remove', '-', 'old second'],
      ['add', '+', 'new second'],
    ])
    expect(parsed.lines.map((line) => [line.oldLine, line.newLine])).toEqual([
      [1, 1],
      [2, undefined],
      [undefined, 2],
      [undefined, 3],
      [3, 4],
      [undefined, 5],
      [10, undefined],
      [undefined, 12],
    ])
    expect(parsed.lines.every((line) => line.commentable)).toBe(true)
  })

  it('handles new, deleted, renamed, /dev/null and CRLF files without inventing a row', () => {
    const deleted = parseDiff('--- a/old.txt\r\n+++ /dev/null\r\n@@ -1,2 +0,0 @@\r\n-one\r\n-two\r\n', 'old.txt', '/dev/null')
    const added = parseDiff('--- /dev/null\r\n+++ b/new.txt\r\n@@ -0,0 +1,2 @@\r\n+one\r\n+two\r\n', '/dev/null', 'new.txt')
    const renamed = parseDiff('diff --git a/old.txt b/new.txt\r\n--- a/old.txt\r\n+++ b/new.txt\r\n@@ -4 +4 @@\r\n-old\r\n+new\r\n', 'old.txt', 'new.txt')

    expect(deleted.lines.map((line) => line.oldLine)).toEqual([1, 2])
    expect(deleted.lines.every((line) => line.newLine === undefined)).toBe(true)
    expect(added.lines.map((line) => line.newLine)).toEqual([1, 2])
    expect(added.lines.every((line) => line.oldLine === undefined)).toBe(true)
    expect(renamed.lines.map((line) => [line.oldPath, line.newPath, line.oldLine, line.newLine])).toEqual([
      ['old.txt', 'new.txt', 4, undefined],
      ['old.txt', 'new.txt', undefined, 4],
    ])
    expect(deleted.lines).toHaveLength(2)
    expect(added.lines).toHaveLength(2)
  })

  it('marks incomplete and malformed hunks as unsafe for comments', () => {
    const truncated = parseDiff('@@ -1,2 +1,2 @@\n-a\n+b\n', 'a', 'b')
    const malformed = parseDiff('@@ -1 +1 @@\n?not a diff line\n', 'a', 'b')
    const extra = parseDiff('@@ -1 +1 @@\n-a\n+b\n+extra\n', 'a', 'b')

    expect(truncated.status).toBe('truncated')
    expect(truncated.issue).toBe('truncated-hunk')
    expect(truncated.lines).toHaveLength(2)
    expect(truncated.lines.every((line) => !line.commentable)).toBe(true)
    expect(malformed.status).toBe('invalid')
    expect(malformed.issue).toBe('invalid-line')
    expect(malformed.lines).toHaveLength(0)
    expect(extra.status).toBe('invalid')
    expect(extra.issue).toBe('invalid-hunk')
    expect(extra.lines.every((line) => !line.commentable)).toBe(true)
  })

  it('does not treat metadata, a trailing split row, or file headers as content', () => {
    const parsed = parseDiff('diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-old\n+new\n\\ No newline at end of file\n', 'a', 'a')

    expect(parsed.status).toBe('valid')
    expect(parsed.lines).toHaveLength(2)
    expect(parsed.lines.some((line) => line.text === ' No newline at end of file')).toBe(false)
    expect(splitFileLines('一行\n')).toEqual(['一行'])
    expect(splitFileLines('一行\n\n')).toEqual(['一行', ''])
  })

  it('rejects malformed headers, zero record positions and unsafe integer ranges', () => {
    for (const header of ['@@ invalid @@', '@@ -0,1 +1,1 @@', '@@ -1,1 +0,1 @@', '@@ -9007199254740991,2 +1,2 @@']) {
      const parsed = parseDiff(`${header}\n-old\n+new\n`, 'a', 'b')
      expect(parsed.status).toBe('invalid')
      expect(parsed.lines).toHaveLength(0)
    }
  })

  it('keeps each line\'s hunk and both counters, as GitLab\'s line codes count them', () => {
    const parsed = parseDiff('@@ -0,0 +1,1 @@\n+first\n@@ -4,2 +5,2 @@\n-gone\n+new\n kept\n', 'a.ts', 'a.ts')
    expect(parsed.hunks).toEqual([{ newCount: 1, newStart: 1, oldCount: 0, oldStart: 0 }, { newCount: 2, newStart: 5, oldCount: 2, oldStart: 4 }])
    expect(parsed.lines.map((line) => [line.hunk, line.oldPosition, line.newPosition])).toEqual([[0, 0, 1], [1, 4, 5], [1, 5, 5], [1, 5, 6]])
  })
})

describe('line endings', () => {
  const endings = (diff: string) => parseDiff(diff, 'a.ts', 'a.ts').lines.map((line) => [line.prefix + line.text, line.ending])

  it('names the ending where nothing else tells a removed line from an added one', () => {
    expect(endings('@@ -1,3 +1,3 @@\n-same\r\n-edit\r\n-tail\n+same\n+edited\n+tail\r\n')).toEqual([
      ['-same', 'crlf'], ['-edit', undefined], ['-tail', undefined],
      ['+same', undefined], ['+edited', undefined], ['+tail', 'crlf'],
    ])
    // A file that has CRLF throughout says nothing about it.
    expect(endings('@@ -1,2 +1,2 @@\n kept\r\n-same\r\n+same \r\n').every(([, ending]) => ending === undefined)).toBe(true)
  })

  it('names a missing final newline on the side that lacks it alone', () => {
    const none = '\\ No newline at end of file\n'
    expect(endings(`@@ -1 +1 @@\n-end\n${none}+end\n`)).toEqual([['-end', 'none'], ['+end', undefined]])
    expect(endings(`@@ -1 +1 @@\n-end\n+end\n${none}`)).toEqual([['-end', undefined], ['+end', 'none']])
    expect(endings(`@@ -1 +1 @@\n-end\n${none}+last\n${none}`)).toEqual([['-end', undefined], ['+last', undefined]])
    expect(endings(`@@ -0,0 +1 @@\n+new\n${none}`)).toEqual([['+new', 'none']])
    expect(endings(`@@ -1 +0,0 @@\n-gone\n${none}`)).toEqual([['-gone', undefined]])
    expect(endings(`@@ -1,2 +1,2 @@\n-a\n+b\n kept\n${none}`)).toEqual([['-a', undefined], ['+b', undefined], [' kept', undefined]])
  })
})

describe('ignoreWhitespace', () => {
  it('matches the lines of a long block that moved because others were put before them', () => {
    const body = Array.from({ length: 700 }, (_, index) => `line ${index}`)
    const diff = `@@ -1,700 +1,702 @@\n${body.map((line) => `-${line}\n`).join('')}+if (ready) {\n${body.map((line) => `+  ${line}\n`).join('')}+}\n`
    const { lines } = ignoreWhitespace(parseDiff(diff, 'a.ts', 'a.ts').lines)
    expect(lines.filter((line) => line.kind !== 'context').map((line) => line.prefix + line.text)).toEqual(['+if (ready) {', '+}'])
    expect(lines.filter((line) => line.whitespaceOnly)).toHaveLength(700)
  })

  it('answers soon for a long block with nothing in common', () => {
    const side = (prefix: string, name: string) => Array.from({ length: 5_000 }, (_, index) => `${prefix}${name} ${index}\n${prefix}\n`).join('')
    const { lines } = parseDiff(`@@ -1,10000 +1,10000 @@\n${side('-', 'old')}${side('+', 'new')}`, 'a.ts', 'a.ts')
    const started = performance.now()
    ignoreWhitespace(lines)
    expect(performance.now() - started).toBeLessThan(2_000)
  })

  it('does not name line endings, which are whitespace', () => {
    const { changed, lines } = ignoreWhitespace(parseDiff('@@ -1 +1 @@\n-same\n+same\r\n', 'a.ts', 'a.ts').lines)
    expect(changed).toBe(false)
    expect(lines.map((line) => [line.kind, line.ending])).toEqual([['context', undefined]])
  })

  it('shows lines that differ only in whitespace as unchanged, best match first, and keeps real changes', () => {
    const { lines } = parseDiff('@@ -1,4 +1,4 @@\n-a  b\n-real\n-  c\n+ab\n+changed\n+    c\n same\n', 'a.ts', 'a.ts')
    const folded = ignoreWhitespace(lines)
    expect(folded.changed).toBe(true)
    expect(folded.lines.map((line) => [line.kind, line.oldLine, line.newLine, line.text, Boolean(line.whitespaceOnly)])).toEqual([
      ['context', 1, 1, 'ab', true],
      ['remove', 2, undefined, 'real', false],
      ['add', undefined, 2, 'changed', false],
      ['context', 3, 3, '    c', true],
      ['context', 4, 4, 'same', false],
    ])
    const onlySpace = ignoreWhitespace(parseDiff('@@ -1 +1 @@\n-x =1\n+x = 1\n', 'a.ts', 'a.ts').lines)
    expect(onlySpace.changed).toBe(false)
    expect(onlySpace.lines).toHaveLength(1)
  })
})

describe('countDiffLines', () => {
  it('agrees with the parsed rows, leaving out file headers and metadata', () => {
    const diff = 'diff --git a/a b/a\nindex 1..2 100644\n--- a/a\n+++ b/a\n@@ -1,3 +1,3 @@\n same\n-old\n+new\n+++ generated\n--- removed\n\\ No newline at end of file\n'
    const rows = parseDiff(diff, 'a', 'a').lines
    expect(countDiffLines(diff)).toEqual({ added: rows.filter((line) => line.kind === 'add').length, removed: rows.filter((line) => line.kind === 'remove').length })
    expect(countDiffLines(diff)).toEqual({ added: 2, removed: 2 })
  })

  it('counts nothing without a hunk, and a last line without a line break', () => {
    expect(countDiffLines('')).toEqual({ added: 0, removed: 0 })
    expect(countDiffLines('--- a/a\n+++ b/a\n')).toEqual({ added: 0, removed: 0 })
    expect(countDiffLines('@@ -1 +1 @@\n-a\n+b')).toEqual({ added: 1, removed: 1 })
  })
})
