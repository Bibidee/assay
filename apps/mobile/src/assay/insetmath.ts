/** Pure resolution (unit-tested): what clearance to leave for the system bars. Android edge-to-edge builds can report a zero inset, so a zero is never trusted. */
export function resolveInsets(os: string, reported: { top: number; bottom: number }, statusBarHeight = 0) {
  if (os !== 'android') return { top: reported.top, bottom: reported.bottom }
  // Zero top inset: fall back to the platform status bar height. Zero bottom inset: assume a three-button bar (48 dp) rather than risk overlapping it.
  const top = reported.top > 0 ? reported.top : statusBarHeight || 24
  const bottom = reported.bottom > 0 ? reported.bottom : 48
  return { top, bottom }
}
