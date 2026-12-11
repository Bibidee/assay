/** Accepts THIS build's link scheme only (assay:// for production, assay-judge:// for the devnet judge build) or a bare request id.
 *  No web domain is trusted, so a look-alike https link can never open a payment. */
export function parsePayTarget(raw: string, judge: boolean): string | null {
  const t = raw.trim()
  const scheme = judge ? 'assay-judge' : 'assay'
  const m = t.match(new RegExp(`^${scheme}://pay/([0-9a-f]{24})/?$`, 'i')) ?? t.match(/^([0-9a-f]{24})$/i)
  return m ? m[1]!.toLowerCase() : null
}

