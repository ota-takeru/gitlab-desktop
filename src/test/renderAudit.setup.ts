// Runs before every other setup file, so the audit's hook is in place when react-dom loads.
import { installRenderAudit } from '../lib/renderAudit'

// React marks the renders it throws away with console.timeStamp only when console.timeStamp and
// performance.measure are there as react-dom loads. Browsers have both; the test environment has
// neither. They go on performance's prototype because fake timers make their performance from it.
console.timeStamp ??= () => undefined
const performanceProto = Object.getPrototypeOf(performance) as Performance
performanceProto.measure ??= (() => undefined) as unknown as Performance['measure']
performanceProto.clearMeasures ??= () => undefined
installRenderAudit(globalThis)
