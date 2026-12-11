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

/** v0 message anchors read from the wire bytes: signer count, fee payer (first static key), recent blockhash. */
export function anchorsOf(m: Uint8Array): { requiredSignatures: number; feePayer: string; blockhash: string } {
  let i = 0
  if (m[0]! & 0x80) i = 1
  const requiredSignatures = m[i]!
  i += 3
  let n = 0
  let shift = 0
  for (;;) {
    const b = m[i++]
    if (b === undefined) throw new MessageMismatch('Malformed message')
    n |= (b & 0x7f) << shift
    if ((b & 0x80) === 0) break
    shift += 7
  }
  const hex = (x: Uint8Array) => Array.from(x, (v) => v.toString(16).padStart(2, '0')).join('')
  if (n < 1 || i + n * 32 + 32 > m.length) throw new MessageMismatch('Malformed message')
  return { requiredSignatures, feePayer: hex(m.slice(i, i + 32)), blockhash: hex(m.slice(i + n * 32, i + n * 32 + 32)) }
}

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
  if (digestOfWire(out) !== prepared.messageDigest) {
    // Wallets may legitimately add read-only safety assertions (e.g. Lighthouse) or tune the priority fee. Locally we only enforce the
    // invariants that are cheap and absolute (same fee payer, single signer, same blockhash); the server then re-validates every
    // instruction against the reviewed financial core and re-simulates the exact bytes before anything is broadcast.
    const a = anchorsOf(messageBytesOf(fromB64(prepared.transaction)))
    const b = anchorsOf(messageBytesOf(fromB64(out)))
    if (a.feePayer !== b.feePayer || a.requiredSignatures !== b.requiredSignatures || b.requiredSignatures !== 1)
      throw new MessageMismatch('The wallet changed who pays or signs. Nothing was submitted.')
    if (a.blockhash !== b.blockhash)
      throw new MessageMismatch('The wallet changed the transaction lifetime. Review and approve again. Nothing was submitted.')
  }
  return out
}
