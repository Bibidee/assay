// PREVIEW ONLY: browsers have no NFC.
const nm = { isSupported: async () => false, isEnabled: async () => false, start: async () => {}, requestTechnology: async () => {}, cancelTechnologyRequest: async () => {}, getTag: async () => null, ndefHandler: { writeNdefMessage: async () => {} } }
export default nm
export const Ndef = { isType: () => false, uri: { decodePayload: () => '' }, uriRecord: () => ({}), encodeMessage: () => null, TNF_WELL_KNOWN: 1, RTD_URI: [0x55] }
export const NfcTech = { Ndef: 'Ndef' }
