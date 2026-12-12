import { Stack } from 'expo-router/stack'
import { StatusBar } from 'expo-status-bar'
import { Providers } from '@/assay/providers'
import { useColors } from '@/assay/theme'
import { useAssayFonts } from '@/assay/fonts'
import { ShareHandler } from '@/assay/share'
import { wirePushListeners } from '@/assay/push'
import { useEffect } from 'react'
import { installCrashGuard } from '@/assay/crashguard'

installCrashGuard()

export { AssayErrorBoundary as ErrorBoundary } from '@/assay/errorview'

function Inner() {
  const c = useColors()
  useEffect(() => wirePushListeners(), [])
  return (
    <>
      <ShareHandler />
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerTitleStyle: { fontFamily: 'PJS_800', fontSize: 17 }, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="token/[mint]" options={{ title: 'Inspect' }} />
        <Stack.Screen name="pay/[id]" options={{ title: 'Pay' }} />
        <Stack.Screen name="merchant" options={{ title: 'Merchant terminal' }} />
        <Stack.Screen name="split" options={{ title: 'Split a bill' }} />
        <Stack.Screen name="earn" options={{ title: 'Earn' }} />
        <Stack.Screen name="rwa" options={{ title: 'Real-world assets' }} />
        <Stack.Screen name="policy" options={{ title: 'Policy' }} />
        <Stack.Screen name="watch" options={{ title: 'Watch & alerts' }} />
        <Stack.Screen name="diagnostics" options={{ title: 'Diagnostics' }} />
      </Stack>
    </>
  )
}
export default function Layout() {
  const [loaded, err] = useAssayFonts()
  if (!loaded && !err) return null
  return (
    <Providers>
      <Inner />
    </Providers>
  )
}
