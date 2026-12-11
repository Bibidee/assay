import { useSyncExternalStore } from 'react'

/**
 * Settlement refresh. After a chain-verified settlement every data screen (wallet, home, Earn positions, Activity) reloads immediately and
 * again after a few seconds, because third-party indexers (positions, provider balances) lag the chain by a few seconds.
 */
let tick = 0
const subs = new Set<() => void>()
const bump = () => { tick += 1; subs.forEach((f) => f()) }
let timers: ReturnType<typeof setTimeout>[] = []
export const REFRESH_DELAYS_MS = [0, 4000, 10000, 20000]

export function settled() {
  timers.forEach(clearTimeout)
  timers = REFRESH_DELAYS_MS.map((d) => setTimeout(bump, d))
}
export const refreshNow = () => bump()
export function useRefreshTick(): number {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => tick, () => tick)
}
