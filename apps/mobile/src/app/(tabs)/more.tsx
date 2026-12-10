import { router } from 'expo-router'
import { Linking } from 'react-native'
import { useSession } from '@/assay/session'
import { Btn, Card, H, Screen, T, short } from '@/assay/ui'
import { IS_JUDGE } from '@/assay/config'

export default function More() {
  const s = useSession()
  const signed = s.status === 'signed-in'
  return (
    <Screen>
      <H>More</H>
      {signed ? <T muted>Signed in as {short(s.address!, 6)} · {IS_JUDGE ? 'devnet judge build' : 'mainnet'}</T> : <T muted>Not signed in</T>}
      <Btn kind="ghost" title="Merchant terminal" onPress={() => router.push('/merchant')} />
      <Btn kind="ghost" title="Policy" onPress={() => router.push('/policy')} />
      <Btn kind="ghost" title="Watch & alerts" onPress={() => router.push('/watch')} />
      <Btn kind="ghost" title="Diagnostics" onPress={() => router.push('/diagnostics')} />
      <Card>
        <T bold>Privacy</T>
        <T small muted>Your wallet signs everything. ASSAY never holds keys or funds. Your address and the actions you request are stored on the ASSAY server to run alerts and receipts; no advertising identifiers or analytics SDKs are used.</T>
        <Btn kind="ghost" title="Privacy policy" onPress={() => Linking.openURL('https://github.com/Bibidee/assay/blob/main/docs/PRIVACY.md')} />
        <Btn kind="ghost" title="Terms" onPress={() => Linking.openURL('https://github.com/Bibidee/assay/blob/main/docs/TERMS.md')} />
      </Card>
      {signed ? <Btn kind="danger" title="Sign out" onPress={s.signOut} /> : null}
    </Screen>
  )
}
