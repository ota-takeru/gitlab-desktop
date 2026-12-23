import { describe, expect, it } from 'vitest'

import buildRs from '../../src-tauri/build.rs?raw'
import capability from '../../src-tauri/capabilities/main.json?raw'
import libRs from '../../src-tauri/src/lib.rs?raw'
import fixtureIpc from '../mock/fixtureIpc.ts?raw'

// The command names are written in places that no compiler links: the Rust handler list, the application manifest
// (build.rs), the capability of the main window, the TypeScript wrappers and the fixture IPC of the browser preview.
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/mock/**'], { eager: true, import: 'default', query: '?raw' })

function registeredCommands(): Set<string> {
  const handlers = /generate_handler!\[([^\]]*)\]/.exec(libRs)?.[1] ?? ''
  return new Set(handlers.split(',').map((name) => name.trim().split('::').at(-1) ?? '').filter(Boolean))
}

/** The commands build.rs puts in the application manifest, which gives each a permission of its own. */
function manifestCommands(): string[] {
  const commands = /\.commands\(&\[([^\]]*)\]/.exec(buildRs)?.[1] ?? ''
  return [...commands.matchAll(/"([a-z_]+)"/g)].map((match) => match[1])
}

/** The commands the main window may call. A permission with a colon belongs to Tauri or a plugin. */
function allowedCommands(): string[] {
  const { permissions } = JSON.parse(capability) as { permissions: string[] }
  return permissions.filter((name) => !name.includes(':')).map((name) => name.replace(/^allow-/, '').replaceAll('-', '_'))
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

  it('declares every registered command in the manifest and allows exactly those to the main window', () => {
    const commands = [...registered].sort()
    expect(manifestCommands().sort()).toEqual(commands)
    expect(allowedCommands().sort()).toEqual(commands)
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
