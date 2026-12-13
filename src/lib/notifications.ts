import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification'
import { isTauri } from './runtime'

export async function enableDesktopNotifications(): Promise<boolean> {
  if (!isTauri()) return false
  if (await isPermissionGranted()) return true
  return await requestPermission() === 'granted'
}
/**
 * Shows a notification; a click on it brings the app forward and opens `url`, a GitLab page on the connected instance.
 * `extra` reaches the plugin's `notify` command whole, and Rust's `on_action` reads `url` from it (src-tauri/src/lib.rs).
 */
export async function notifyWorkspace(body: string, url?: string): Promise<void> {
  if (!isTauri()) return
  if (!await isPermissionGranted()) return
  sendNotification({ title: 'GitLab Desktop', body, ...(url ? { extra: { url } } : {}) })
}
