import { defineConfig } from 'vitest/config'
import babel from '@rolldown/plugin-babel'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'

export default defineConfig({
  // React Compiler memoizes each component's values and elements, so a parent rendering again does not render
  // children whose props did not change. Tests run the same compiled components as the app. The tests' own components
  // are left as written: some render for nothing on purpose, to check what counts renders.
  plugins: [react(), babel({ exclude: [/\.test\.tsx?$/, /[\\/]src[\\/]test[\\/]/], presets: [reactCompilerPreset()] })],
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    // Several checkouts often run tests at once. For a run with nothing else on the PC, VITEST_MAX_WORKERS=6 is faster.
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
