// Runs before every other setup file, so the audit's hook is in place when react-dom loads.
import { installRenderAudit } from '../lib/renderAudit'

installRenderAudit(globalThis)
