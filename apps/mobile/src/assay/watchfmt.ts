import { formatScaled } from '@assay/decision'

/** Threshold / observation text for a watch metric (shared by Watch, Home and the inbox). */
export const fmtThreshold = (metric: string, t: string) => { try { return metric === 'price_usd' || metric === 'liquidity_usd' ? `$${formatScaled(BigInt(t), 18, 6)}` : `${Number(t) / 100}%`; } catch { return t } }

/** Plain-language push status for an inbox row. */
export const pushLabel = (p?: string | null) => (!p ? 'Notification not attempted' : p.includes('sent') ? 'Notification delivered' : p.includes('revoked') ? 'Notification not delivered: device registration was no longer valid' : p.includes('failed') ? 'Notification delivery failed' : 'Notification pending')
