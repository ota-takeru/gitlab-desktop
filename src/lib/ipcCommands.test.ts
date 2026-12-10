import { describe, expect, it } from 'vitest'

import libRs from '../../src-tauri/src/lib.rs?raw'
import fixtureIpc from '../mock/fixtureIpc.ts?raw'

// The command names are strings in three places that no compiler links: the Rust
// handler list, the TypeScript wrappers and the fixture IPC used by the browser preview.
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/mock/**'], { eager: true, import: 'default', query: '?raw' })

function registeredCommands(): Set<string> {
  const handlers = /generate_handler!\[([^\]]*)\]/.exec(libRs)?.[1] ?? ''
  return new Set(handlers.split(',').map((name) => name.trim().split('::').at(-1) ?? '').filter(Boolean))
}

function calledCommands(): Set<string> {
  const names = new Set<string>()
  for (const text of Object.values(sources)) {
    for (const match of text.matchAll(/\b(?:invoke|call)\b[^('\n]*\(\s*'([a-z][a-z_]*)'/g)) names.add(match[1])
    for (const match of text.matchAll(/_COMMAND\s*=\s*'([a-z][a-z_]*)'/g)) names.add(match[1])
  }
  return names
}

function fixtureCommands(): Set<string> {
  // Only the switch on the command name; the switches after it are on query and action kinds.
  const start = fixtureIpc.indexOf('switch (command)')
  const commands = fixtureIpc.slice(start, fixtureIpc.indexOf('switch (', start + 1))
  return new Set([...commands.matchAll(/case '([a-z][a-z_]*)'/g)].map((match) => match[1]))
}

describe('IPC command names', () => {
  const registered = registeredCommands()

  it('reads the Rust handler list and the frontend sources', () => {
    expect(registered.size).toBeGreaterThan(10)
    expect(Object.keys(sources).length).toBeGreaterThan(10)
  })

  it('calls only commands the Rust side registers', () => {
    expect([...calledCommands()].filter((name) => !registered.has(name))).toEqual([])
  })

  it('calls every registered command from the frontend', () => {
    const called = calledCommands()
    expect([...registered].filter((name) => !called.has(name))).toEqual([])
  })

  it('answers in the fixture IPC only commands the Rust side registers', () => {
    expect([...fixtureCommands()].filter((name) => !registered.has(name))).toEqual([])
  })
})
