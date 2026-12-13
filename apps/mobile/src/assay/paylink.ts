/** Accepts THIS build's link scheme only (assay:// for production, assay-judge:// for the devnet judge build) or a bare request id.
 *  No web domain is trusted, so a look-alike https link can never open a payment. */
export function parsePayTarget(raw: string, judge: boolean): string | null {
  const t = raw.trim()
  const scheme = judge ? 'assay-judge' : 'assay'
  const m = t.match(new RegExp(`^${scheme}://pay/([0-9a-f]{24})/?$`, 'i')) ?? t.match(/^([0-9a-f]{24})$/i)
  return m ? m[1]!.toLowerCase() : null
}


const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
/** What a scanned/typed string refers to. A token target only OPENS the read-only inspection screen; it never starts a transaction. */
export type ScanTarget = { kind: 'pay'; id: string } | { kind: 'token'; mint: string }
export function parseScanTarget(raw: string, judge: boolean): ScanTarget | null {
  const pay = parsePayTarget(raw, judge)
  if (pay) return { kind: 'pay', id: pay }
  const t = raw.trim()
  const scheme = judge ? 'assay-judge' : 'assay'
  const m = t.match(new RegExp(`^${scheme}://token/([1-9A-HJ-NP-Za-km-z]{32,44})/?$`)) ?? t.match(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})$/) ?? (B58.test(t) ? [t, t] : null)
  return m ? { kind: 'token', mint: m[1]! } : null
}

/** A link that belongs to the OTHER installed ASSAY build. Both builds can be installed together; a link must never be silently reinterpreted by the wrong one. */
export function otherNetworkOf(raw: string, judge: boolean): 'mainnet' | 'devnet' | null {
  const t = raw.trim().toLowerCase()
  if (!judge && t.startsWith('assay-judge://')) return 'devnet'
  if (judge && /^assay:\/\//.test(t)) return 'mainnet'
  return null
}
export const wrongNetworkMessage = (n: 'mainnet' | 'devnet') => `That link is for ${n === 'devnet' ? 'the devnet test build (assay-judge)' : 'the mainnet build (assay)'}. This build works on ${n === 'devnet' ? 'mainnet' : 'devnet'} only, so nothing was opened. Open the link in the matching ASSAY app.`
