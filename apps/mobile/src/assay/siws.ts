/** Sign-In With Solana text layout (the exact layout ASSAY's server parses). Used when a wallet authorizes without returning its own sign-in result,
 *  so the same open wallet session can sign this message instead of starting a second connection. */
export interface SiwsPayload { domain: string; statement: string; uri: string; version: string; chainId: string; nonce: string; issuedAt: string; expirationTime: string }

export function formatSiws(p: SiwsPayload, address: string): string {
  return `${p.domain} wants you to sign in with your Solana account:\n${address}\n\n${p.statement}\n\nURI: ${p.uri}\nVersion: ${p.version}\nChain ID: ${p.chainId}\nNonce: ${p.nonce}\nIssued At: ${p.issuedAt}\nExpiration Time: ${p.expirationTime}`
}

/** MWA wallets return either the 64-byte signature or message||signature; accept both and nothing else. */
export function signatureOf(signed: Uint8Array, message: Uint8Array): Uint8Array | null {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) return signed.slice(message.length)
  return null
}
