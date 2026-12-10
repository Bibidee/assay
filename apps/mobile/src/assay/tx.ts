import { sha256Hex } from '@assay/decision'
import { getBase64Decoder, getBase64Encoder, getTransactionDecoder, getTransactionEncoder, type Transaction } from '@solana/kit'

/** Wire format: compact-u16 signature count, 64*n signature bytes, then the message. Returns the message bytes. */
export function messageBytesOf(wire: Uint8Array): Uint8Array {
  let n = 0
  let shift = 0
  let i = 0
  for (;;) {
    const b = wire[i++]
    if (b === undefined) throw new Error('Malformed transaction')
    n |= (b & 0x7f) << shift
    if ((b & 0x80) === 0) break
    shift += 7
  }
  const start = i + n * 64
  if (start >= wire.length) throw new Error('Malformed transaction')
  return wire.slice(start)
}

export const fromB64 = (s: string) => new Uint8Array(getBase64Encoder().encode(s))
export const toB64 = (b: Uint8Array) => getBase64Decoder().decode(b)

export function digestOfWire(b64: string): string {
  return sha256Hex(messageBytesOf(fromB64(b64)))
}

export class MessageMismatch extends Error {}

/** Verify the bytes we are about to sign match what the server evaluated; sign with the wallet; verify the wallet did not alter the message. */
export async function signPrepared(
  prepared: { transaction: string; messageDigest: string },
  signTransaction: (t: Transaction) => Promise<Transaction>,
): Promise<string> {
  if (digestOfWire(prepared.transaction) !== prepared.messageDigest)
    throw new MessageMismatch('The transaction does not match the reviewed digest. Nothing was signed.')
  const tx = getTransactionDecoder().decode(fromB64(prepared.transaction))
  const signed = await signTransaction(tx)
  const out = toB64(new Uint8Array(getTransactionEncoder().encode(signed)))
  if (digestOfWire(out) !== prepared.messageDigest)
    throw new MessageMismatch('The wallet returned a different message than the one reviewed. Nothing was submitted.')
  return out
}
