import NfcManager, { Ndef, NfcTech } from 'react-native-nfc-manager'

/** NFC is used for exactly one thing: reading or writing a payment-request link (NDEF URI) on a tag, only after an explicit tap on the NFC button. */
export async function nfcAvailable(): Promise<boolean> {
  try { return (await NfcManager.isSupported()) && (await NfcManager.isEnabled()) } catch { return false }
}

export async function readPaymentTag(): Promise<string | null> {
  try {
    await NfcManager.start()
    await NfcManager.requestTechnology(NfcTech.Ndef)
    const tag = await NfcManager.getTag()
    const rec = tag?.ndefMessage?.find((r) => Ndef.isType(r, Ndef.TNF_WELL_KNOWN, Ndef.RTD_URI))
    return rec ? Ndef.uri.decodePayload(Uint8Array.from(rec.payload)) : null
  } finally { await NfcManager.cancelTechnologyRequest().catch(() => {}) }
}

export async function writePaymentTag(uri: string): Promise<void> {
  try {
    await NfcManager.start()
    await NfcManager.requestTechnology(NfcTech.Ndef)
    const bytes = Ndef.encodeMessage([Ndef.uriRecord(uri)])
    if (!bytes) throw new Error('Could not encode the tag')
    await NfcManager.ndefHandler.writeNdefMessage(bytes)
  } finally { await NfcManager.cancelTechnologyRequest().catch(() => {}) }
}
