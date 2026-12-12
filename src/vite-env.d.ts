/// <reference types="vite/client" />

declare global {
  interface ImportMetaEnv {
    /** The release build's notes, written by `scripts/release-notes.mjs`. */
    readonly VITE_RELEASE_NOTES?: string
  }

  /** Chromium 140 and later (WebView2 among them) scroll only the nearest scroll box with `container: 'nearest'`; TypeScript's DOM types do not have it yet. */
  interface ScrollIntoViewOptions {
    container?: 'all' | 'nearest'
  }

  interface Window {
    __TAURI__?: unknown
    __TAURI_INTERNALS__?: unknown
  }
}

export {}
