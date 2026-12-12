import * as Haptics from 'expo-haptics'

/** Haptics degrade silently on hardware without a vibration motor. Success is reserved for VERIFIED settlement, never for "a signature came back". */
const run = (fn: () => Promise<void>) => { try { void fn().catch(() => {}) } catch { /* unsupported hardware */ } }
export const haptic = {
  /** Amount entry / chip selection. */
  tick: () => run(() => Haptics.selectionAsync()),
  /** A QR code was read and recognised. */
  scanned: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** A risk warning or block is shown. */
  warn: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  /** The wallet approved signing (not settlement). */
  approved: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** The wallet rejected / the user declined. */
  rejected: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  /** Chain-verified settlement only. */
  verified: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
}
