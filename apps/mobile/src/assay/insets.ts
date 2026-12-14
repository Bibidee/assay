import { Platform, StatusBar } from 'react-native'
import { resolveInsets } from './insetmath'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** The one source of truth for status-bar and navigation-bar clearance. */
export function useSystemInsets() {
  const i = useSafeAreaInsets()
  return resolveInsets(Platform.OS, i, StatusBar.currentHeight ?? 0)
}
