/** Turns raw Mobile Wallet Adapter / network errors into plain guidance. Never hides the underlying cause. */
export function explainWalletError(e: unknown, judge: boolean): string {
  const raw = String((e as any)?.message ?? e ?? '')
  const m = raw.toLowerCase()
  if (m.includes('found no installed wallet') || m.includes('no wallet') || m.includes('activity not found') || m.includes('no activity') || m.includes('wallet not found'))
    return 'No compatible Solana wallet was found on this phone. Install Phantom or Solflare from the Google Play Store, create or import a wallet, then try again.'
  if (m.includes('declined') || m.includes('rejected') || m.includes('cancel') || m.includes('user denied') || m.includes('not_authorized'))
    return 'The connection was declined in your wallet. Nothing was sent. Tap Connect to try again.'
  if (m.includes('cluster') || m.includes('chain') || m.includes('network') && m.includes('mismatch') || m.includes('testnet') || m.includes('devnet'))
    return judge
      ? 'Your wallet is on the wrong network. In Phantom: Settings, then Developer Settings > turn on Testnet Mode, then select Solana Devnet, and connect again.'
      : 'Your wallet is on a different network. Switch it to Solana Mainnet and connect again.'
  if (m.includes('unexpected signature')) return 'Your wallet returned an unexpected signature format, so ASSAY did not sign you in. Try another supported wallet (Phantom or Solflare).'
  if (m.includes('timeout') || m.includes('timed out') || m.includes('session') && m.includes('closed') || m.includes('websocket'))
    return 'The wallet session ended before it finished. Open your wallet once, then tap Connect again.'
  if (m.includes('failed to fetch') || m.includes('network request failed') || m.includes('503') || m.includes('502'))
    return 'ASSAY could not reach its server. Check your connection and try again. No funds were affected.'
  return `Could not connect: ${raw || 'unknown error'}`
}

/** True when the person said no in the wallet: never retried through another path, never turned into a second prompt. */
export function isUserDecline(e: unknown): boolean {
  const m = String((e as any)?.message ?? e ?? '').toLowerCase()
  return m.includes('declined') || m.includes('rejected') || m.includes('cancel') || m.includes('user denied') || m.includes('not_authorized')
}
