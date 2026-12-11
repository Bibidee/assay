import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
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

/** Floating pill tab bar: active tab gets a soft pill, Scan is the raised centre action. */
function PillBar({ state, descriptors, navigation }: any) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 10) + 6, paddingHorizontal: 16 }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.tabBar, borderRadius: 34, padding: 6, borderWidth: c.dark ? 1 : 0, borderColor: 'rgba(240,199,102,0.3)', shadowColor: '#2A1A80', shadowOpacity: c.dark ? 0.6 : 0.22, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12 }}>
        {state.routes.map((route: any, i: number) => {
          const focused = state.index === i
          const title = descriptors[route.key].options.title ?? route.name
          const [on, off] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline']
          const press = () => {
            const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
            if (!focused && !e.defaultPrevented) navigation.navigate(route.name)
          }
          if (route.name === 'scan')
            return (
              <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel="Scan to pay" accessibilityState={{ selected: focused }} onPress={press} style={({ pressed }) => ({ flex: 1, alignItems: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
                <LinearGradient colors={['#FFDF92', '#C8962E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', shadowColor: '#E8B84A', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}>
                  <Ionicons name="scan" size={26} color="#1A1203" />
                </LinearGradient>
              </Pressable>
            )
          const color = focused ? c.accent : c.faint
          return (
            <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: focused }} onPress={press} style={{ flex: 1.15, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 26, backgroundColor: focused ? c.accentSoft : 'transparent', gap: 2 }}>
              <Ionicons name={focused ? on : off} size={22} color={color} />
              <Text style={{ color, fontSize: 11, fontWeight: focused ? '800' : '600' }}>{title}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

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
