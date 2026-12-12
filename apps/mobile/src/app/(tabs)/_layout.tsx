import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text } from '@/assay/text'
import { useColors } from '@/assay/theme'

const ICONS: Record<string, [any, any]> = {
  index: ['home', 'home-outline'],
  explore: ['compass', 'compass-outline'],
  scan: ['scan', 'scan-outline'],
  wallet: ['wallet', 'wallet-outline'],
  more: ['grid', 'grid-outline'],
}

/** Docked tab bar: hairline top rule, gold marker over the active tab, Scan as a raised violet block. */
function PillBar({ state, descriptors, emitter, navigateToTab }: any) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View accessibilityRole="tablist" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: c.tabBar, borderTopWidth: 1, borderTopColor: c.border, paddingBottom: Math.max(insets.bottom, 8), paddingTop: 6 }}>
      {state.routes.map((route: any, i: number) => {
        const focused = state.index === i
        const title = descriptors[route.key].options.title ?? route.name
        const [on, off] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline']
        const press = () => {
          // expo-router 58 hands a custom tabBar {state, descriptors, emitter, navigateToTab, insets}; there is NO `navigation` prop.
          // (Using `navigation.emit` threw "Cannot read property 'emit' of undefined" and closed the app.) Never throw from a press.
          try {
            const e = emitter?.emit?.({ type: 'tabPress', target: route.key, canPreventDefault: true })
            if (!focused && !e?.defaultPrevented) {
              if (typeof navigateToTab === 'function') navigateToTab(route.key)
              else router.navigate(route.name === 'index' ? '/' : (`/${route.name}` as any))
            }
          } catch {
            if (!focused) router.navigate(route.name === 'index' ? '/' : (`/${route.name}` as any))
          }
        }
        if (route.name === 'scan')
          return (
            <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel="Scan to pay" accessibilityState={{ selected: focused }} onPress={press} style={({ pressed }) => ({ flex: 1, alignItems: 'center', marginBottom: 4, transform: [{ translateY: pressed ? 1 : 0 }] })}>
              <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: '#5B3DF5', alignItems: 'center', justifyContent: 'center', marginTop: -26, borderWidth: 4, borderColor: c.bg }}>
                <Ionicons name="scan" size={26} color="#FFFFFF" />
              </View>
            </Pressable>
          )
        const color = focused ? c.text : c.faint
        return (
          <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: focused }} onPress={press} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, gap: 3 }}>
            <View style={{ position: 'absolute', top: -7, width: 26, height: 3, backgroundColor: focused ? c.gold : 'transparent' }} />
            <Ionicons name={focused ? on : off} size={22} color={color} />
            <Text style={{ color, fontSize: 11, fontWeight: focused ? '800' : '600' }}>{title}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export { AssayErrorBoundary as ErrorBoundary } from '@/assay/errorview'

export default function TabsLayout() {
  const c = useColors()
  return (
    <Tabs tabBar={(p) => <PillBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
      <Tabs.Screen name="scan" options={{ title: 'Scan' }} />
      <Tabs.Screen name="wallet" options={{ title: 'Wallet' }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
    </Tabs>
  )
}
