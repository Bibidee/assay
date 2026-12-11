import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

const native = Platform.OS === 'android' ? requireOptionalNativeModule<{ setPortfolio(text: string | null): boolean }>('AssayWidget') : null

/** Show (or with null, clear) the portfolio line on the launcher widget. Returns false when the native module is unavailable. */
export function setWidgetPortfolio(text: string | null): boolean {
  try { return native?.setPortfolio(text) ?? false } catch { return false }
}
