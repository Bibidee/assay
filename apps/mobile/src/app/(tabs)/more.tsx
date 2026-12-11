import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Toggle } from '@/assay/toggle'
import { getWidgetOptIn, setWidgetOptIn } from '@/assay/widget'
import { Linking } from 'react-native'
import { useSession } from '@/assay/session'
import { Btn, Card, Chevron, Icon, ListRow, Notice, Pill, Screen, SectionTitle, short } from '@/assay/ui'
import { IS_JUDGE } from '@/assay/config'
import { space } from '@/assay/theme'

export default function More() {
  const s = useSession()
  const signed = s.status === 'signed-in'
  const [wOn, setWOn] = useState(false)
  useEffect(() => { void getWidgetOptIn().then(setWOn) }, [])
  return (
    <Screen large title="More" subtitle={signed ? short(s.address!, 6) : 'Not connected'} right={<Pill label={IS_JUDGE ? 'Devnet' : 'Mainnet'} tone={IS_JUDGE ? 'warn' : 'accent'} dot />}>
      <SectionTitle>Tools</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        <ListRow left={<Icon name="storefront" />} title="Get paid" subtitle="Merchant terminal with QR" right={<Chevron />} onPress={() => router.push('/merchant')} />
        <ListRow left={<Icon name="notifications" tone="warn" />} title="Watch & alerts" subtitle="Price and liquidity rules" right={<Chevron />} onPress={() => router.push('/watch')} />
        <ListRow left={<Icon name="options" />} title="Policy" subtitle="Your soft limits; safety rules are fixed" right={<Chevron />} onPress={() => router.push('/policy')} last />
      </Card>
      <SectionTitle>Home-screen widget</SectionTitle>
      <Card>
        <Toggle label="Show portfolio value on widget" hint="Off by default. When on, a CoinGecko reference value is shown on your launcher widget, visible to anyone who sees your home screen." value={wOn} onChange={(v) => { setWOn(v); void setWidgetOptIn(v) }} />
      </Card>
      <SectionTitle>About</SectionTitle>
      <Card padded={false} style={{ paddingHorizontal: space.lg }}>
        <ListRow left={<Icon name="pulse" tone="muted" />} title="Diagnostics" subtitle="Backend, network and provider status" right={<Chevron />} onPress={() => router.push('/diagnostics')} />
        <ListRow left={<Icon name="lock-closed" tone="muted" />} title="Privacy policy" right={<Chevron />} onPress={() => Linking.openURL('https://github.com/Bibidee/assay/blob/main/docs/PRIVACY.md')} />
        <ListRow left={<Icon name="document-text" tone="muted" />} title="Terms" right={<Chevron />} onPress={() => Linking.openURL('https://github.com/Bibidee/assay/blob/main/docs/TERMS.md')} last />
      </Card>
      <Notice>ASSAY never holds your keys or funds. Market data can be wrong or stale. Nothing here is financial advice.</Notice>
      {signed ? <Btn kind="ghost" title="Sign out" onPress={s.signOut} /> : null}
    </Screen>
  )
}
