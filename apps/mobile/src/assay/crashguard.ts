/**
 * Event-handler exceptions are not caught by React error boundaries and, in release builds, terminate the whole app.
 * Keep the app alive, remember the last error for Diagnostics, and never hide it from the console/logcat.
 */
let last: { message: string; at: number } | null = null
export const lastJsError = () => last
export function installCrashGuard() {
  const g: any = globalThis as any
  const eu = g.ErrorUtils
  if (!eu?.setGlobalHandler || g.__assayGuard) return
  g.__assayGuard = true
  const prev = eu.getGlobalHandler?.()
  eu.setGlobalHandler((e: any, isFatal?: boolean) => {
    last = { message: String(e?.message ?? e).slice(0, 300), at: Date.now() }
    console.error('[assay] uncaught JS error' + (isFatal ? ' (fatal, contained)' : ''), e)
    // Native-side faults (not JS errors) still terminate normally; only JS exceptions are contained here.
    if (!(e instanceof Error) && prev) prev(e, isFatal)
  })
}
