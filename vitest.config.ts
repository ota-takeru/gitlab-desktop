import { defineConfig } from 'vitest/config'
import babel from '@rolldown/plugin-babel'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'

function appCompilerPreset() {
  const preset = reactCompilerPreset()
  preset.rolldown = { ...preset.rolldown, filter: { ...preset.rolldown?.filter, id: { exclude: /\.test\.tsx?$/ } } }
  return preset
}

export default defineConfig({
  // The app's components run compiled by React Compiler, as in the app (see vite.config.ts). The tests' own
  // components are not: some render wastefully on purpose, to test the render audit.
  plugins: [react(), babel({ presets: [appCompilerPreset()] })],
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    maxWorkers: 2,
    // One jsdom per worker instead of per file, keeping each file's module isolation; about half the time of the default pool.
    pool: 'vmThreads',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/renderAudit.setup.ts', './src/test/setup.ts'],
    css: true,
    restoreMocks: true,
    // Whole screens render in jsdom; a loaded machine running the full suite needs more than the default 5s.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Development-only screens and fixture data are not part of the shipped app.
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/*.d.ts', 'src/lib/emojiData.json', 'src/mock/**', 'src/pages/**'],
      reporter: ['text-summary', 'html', 'json-summary'],
      reportsDirectory: 'output/coverage',
      // A little under the measured coverage (2026-10-27: 84.9 / 80.3 / 84.1 / 88.8), so a drop fails the run.
      thresholds: { statements: 84, branches: 79, functions: 83, lines: 88 },
    },
  },
})
