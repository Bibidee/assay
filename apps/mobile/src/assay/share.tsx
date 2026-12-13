import { useEffect } from 'react'
import { router } from 'expo-router'
import { useShareIntent } from 'expo-share-intent'
import { Alert } from 'react-native'
import { otherNetworkOf, parsePayTarget, wrongNetworkMessage } from './paylink'
import { IS_JUDGE } from './config'

const ADDRESS = /[1-9A-HJ-NP-Za-km-z]{32,44}/

/** Android share target: text shared into ASSAY opens a payment request (this build's links only) or inspects a pasted token mint. Nothing is executed. */
export function ShareHandler() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent()
  useEffect(() => {
    if (!hasShareIntent) return
    const text = String(shareIntent?.text ?? shareIntent?.webUrl ?? '').trim()
    const other = otherNetworkOf(text, IS_JUDGE)
    const id = parsePayTarget(text, IS_JUDGE)
    if (other) Alert.alert('Wrong ASSAY build', wrongNetworkMessage(other))
    else if (id) router.push(`/pay/${id}`)
    else { const m = text.match(ADDRESS); if (m) router.push(`/token/${m[0]}`) }
    resetShareIntent()
  }, [hasShareIntent, shareIntent, resetShareIntent])
  return null
}
