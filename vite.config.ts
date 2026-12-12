import { defineConfig } from 'vite'
import babel from '@rolldown/plugin-babel'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'

/** Matches a package directory in node_modules on any platform. */
const pkg = (names: string) => new RegExp(`node_modules[\\\\/](?:${names})[\\\\/]`)

export default defineConfig({
  // React Compiler memoizes each component's values and elements, so a parent rendering again does not render
  // children whose props did not change. Tests run the same compiled components as the app (vitest.config.ts).
  // Only builds are compiled: the dev server transforms each module as it is asked for, and Babel there made the
  // first screen take minutes, past the wait of the screenshot checks.
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }).then((plugin) => ({ ...plugin, apply: 'build' as const }))],
  clearScreen: false,
  server: {
    host: 'localhost',
    port: 1420,
    strictPort: true,
    watch: {
      // Cargo writes/locks native build artifacts while the frontend is running.
      ignored: ['**/src-tauri/**', '**/output/**', '**/.playwright-cli/**'],
    },
  },
  preview: {
    host: 'localhost',
    port: 1421,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        // Large libraries get their own chunks, so a change to the app does not rewrite them.
        // A group also takes the dependencies of what it matches, and the first group wins:
        // what the first screen needs comes first, or the editor (loaded with the review
        // screen) would take React's JSX runtime and every chunk would load it at start.
        codeSplitting: {
          groups: [
            { name: 'react', test: pkg('react|react-dom|scheduler|@tanstack') },
            { name: 'markdown', test: pkg('react-markdown|remark-[^\\\\/]+|rehype-[^\\\\/]+|unified|mdast-[^\\\\/]+|micromark[^\\\\/]*|hast-[^\\\\/]+|unist-[^\\\\/]+|vfile[^\\\\/]*') },
            { name: 'highlight', test: pkg('highlight\\.js|lowlight') },
            { name: 'prosemirror', test: pkg('prosemirror-[^\\\\/]+|orderedmap|rope-sequence|w3c-keyname') },
            { name: 'editor', test: pkg('@tiptap|linkifyjs|markdown-it|mdurl|uc\\.micro|entities|punycode\\.js') },
          ],
        },
      },
    },
  },
})
