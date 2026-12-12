import { Editor } from '@tiptap/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { MockMarkdown } from '../../components/mock/MockMarkdown'
import { canEditAsRichText, createRichMarkdownExtensions } from '../richMarkdown'
import data from './glfmExamples.json'
import known from './knownDifferences.json'
import { visualTree, type VisualTreeOptions } from '../../test/visualTree'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

interface Example { id: string; markdown: string; html: string | null }
const examples = (data.examples as Example[]).filter((example) => example.html !== null)

function tree(html: string, options?: VisualTreeOptions): string {
  const root = document.createElement('div')
  root.innerHTML = html
  return visualTree(root, options)
}

/** What GitLab shows for each example, next to what the app shows; only the examples that differ. */
function differences(shown: (example: Example) => string | null, options?: VisualTreeOptions) {
  const found: Record<string, { gitlab: string; app: string }> = {}
  for (const example of examples) {
    const app = shown(example)
    if (app === null) continue
    const gitlab = tree(example.html!, options)
    if (gitlab !== app) found[example.id] = { app, gitlab }
  }
  return found
}

/**
 * Unexpected differences fail, and so do listed ones that no longer differ, so the list stays true.
 * With PARITY_REPORT set to a folder, every difference is also written there, with the Markdown, to read through.
 */
async function expectKnown(name: string, found: Record<string, { gitlab: string; app: string }>, listed: Record<string, string>) {
  const report = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PARITY_REPORT
  if (report) {
    // The app's types leave out Node's; the tests run in Node, where this module is there.
    const fileSystem = 'node:fs'
    const { writeFileSync } = await import(/* @vite-ignore */ fileSystem) as { writeFileSync: (path: string, data: string) => void }
    const sources = new Map(examples.map((example) => [example.id, example.markdown]))
    const entries = Object.entries(found).map(([id, difference]) => ({ id, known: listed[id as keyof typeof listed] ?? null, markdown: sources.get(id), ...difference }))
    writeFileSync(`${report}/${name}.json`, JSON.stringify(entries, null, 1))
  }
  const unexpected = Object.fromEntries(Object.entries(found).filter(([id]) => !(id in listed)))
  const fixed = Object.keys(listed).filter((id) => !(id in found))
  expect(unexpected).toEqual({})
  expect(fixed).toEqual([])
}

let editor: Editor | null = null
afterAll(() => editor?.destroy())

describe('GitLab Markdown parity (GitLab\'s published GLFM examples)', () => {
  it('shows a comment body as GitLab renders it', async () => {
    const found = differences((example) => tree(renderToStaticMarkup(<MarkdownLinkProvider instanceUrl="https://gitlab.example" projectUrl="https://gitlab.example/group/project"><MockMarkdown body={example.markdown} /></MarkdownLinkProvider>), { instanceUrl: 'https://gitlab.example' }))
    await expectKnown('rendered', found, known.rendered)
  })

  it('shows a body in the rich editor as GitLab renders it, for every body the rich editor opens', async () => {
    editor = new Editor({ element: document.createElement('div'), extensions: createRichMarkdownExtensions() })
    const options: VisualTreeOptions = { unwrapItemParagraphs: true }
    const refused: string[] = []
    const found = differences((example) => {
      if (!canEditAsRichText(example.markdown)) {
        refused.push(example.id)
        return null
      }
      editor!.commands.setContent(example.markdown, { contentType: 'markdown', emitUpdate: false })
      return visualTree(editor!.view.dom, { ...options, dropTrailingEmptyParagraph: true, preWrap: true })
    }, options)
    await expectKnown('editor', found, known.editor)
    // The bodies the rich editor does not open (it would change their Markdown) are compared too, so a change that
    // makes it refuse more of them does not pass as fewer differences.
    expect(refused).toEqual(known.editorRefuses)
  })
})
