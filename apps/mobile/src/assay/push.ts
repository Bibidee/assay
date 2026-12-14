import * as Notifications from 'expo-notifications'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { router } from 'expo-router'
import { api } from './api'

const KEY = 'assay.fcm.token'

/** Alerts are strictly opt-in: nothing is requested at launch; the permission prompt appears only after the user turns alerts on. */
export async function enableAlerts(): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS !== 'android') return { ok: false, reason: 'Android only' }
  // eslint-disable-next-line import/namespace
  await Notifications.setNotificationChannelAsync('alerts', { name: 'Price alerts', importance: Notifications.AndroidImportance.HIGH })
  const cur = await Notifications.getPermissionsAsync()
  const perm = cur.granted ? cur : await Notifications.requestPermissionsAsync()
  if (!perm.granted) return { ok: false, reason: 'Notification permission was not granted.' }
  let token: string
  try { token = String((await Notifications.getDevicePushTokenAsync()).data) } catch { return { ok: false, reason: 'Push is not configured in this build (missing Firebase configuration).' } }
  const previous = await SecureStore.getItemAsync(KEY)
  await api('POST', '/v1/devices', { fcmToken: token, previousToken: previous && previous !== token ? previous : undefined, consent: true })
  await SecureStore.setItemAsync(KEY, token)
  return { ok: true }
}

export async function disableAlerts(): Promise<void> {
  const token = await SecureStore.getItemAsync(KEY)
  if (token) await api('DELETE', '/v1/devices', { fcmToken: token }).catch(() => {})
  await SecureStore.deleteItemAsync(KEY)
}
export const alertsEnabled = async () => !!(await SecureStore.getItemAsync(KEY))

/** Call once at app start: re-register refreshed FCM tokens (only if the user already opted in) and route taps into the app. */
export function wirePushListeners(): () => void {
  Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) })
  const refresh = Notifications.addPushTokenListener(async (t) => {
    const prev = await SecureStore.getItemAsync(KEY); if (!prev) return // not opted in
    const token = String(t.data)
    await api('POST', '/v1/devices', { fcmToken: token, previousToken: prev, consent: true }).then(() => SecureStore.setItemAsync(KEY, token)).catch(() => {})
  })
  const tap = Notifications.addNotificationResponseReceivedListener((r) => {
    const link = String((r.notification.request.content.data as any)?.deeplink ?? '')
    const m = link.match(/^assay(?:-judge)?:\/\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})$/)
    if (m) router.push(`/token/${m[1]}`) // only token-inspect links are accepted from a notification
  })
  return () => { refresh.remove(); tap.remove() }
}

/** Last test-push per-device result, kept for the Diagnostics screen only. */
export const pushDiag: { last: unknown; at: number | null } = { last: null, at: null }
