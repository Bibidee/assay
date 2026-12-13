import * as SecureStore from 'expo-secure-store'
import { setWidgetPortfolio } from '../../modules/assay-widget'

const KEY = 'assay.widget.portfolio.optin'
export const getWidgetOptIn = async (): Promise<boolean> => (await SecureStore.getItemAsync(KEY).catch(() => null)) === '1'
export async function setWidgetOptIn(on: boolean) {
  await SecureStore.setItemAsync(KEY, on ? '1' : '0').catch(() => {})
  if (!on) setWidgetPortfolio(null)
}
/** Push the reference portfolio value to the launcher widget — only if the user opted in. Value is a CoinGecko reference, not a liquidation value. */
export async function syncWidget(valueUsd: number | null, lowerBound = false) {
  if (valueUsd == null || !Number.isFinite(valueUsd)) return
  if (!(await getWidgetOptIn())) return
  const t = new Date().toISOString().slice(11, 16)
  setWidgetPortfolio(`${lowerBound ? 'At least ' : ''}$${valueUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} · ref ${t} UTC`)
}
