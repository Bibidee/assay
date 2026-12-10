import { type ReactNode } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { useColors, type Colors } from './theme'

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const c = useColors()
  const inner = <View style={{ padding: 16, gap: 14 }}>{children}</View>
  return scroll ? (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic">{inner}</ScrollView>
  ) : (
    <View style={{ flex: 1, backgroundColor: c.bg }}>{inner}</View>
  )
}

export function H({ children }: { children: ReactNode }) {
  const c = useColors()
  return <Text accessibilityRole="header" style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>{children}</Text>
}
export function T({ children, muted, small, bold, color, style }: { children: ReactNode; muted?: boolean; small?: boolean; bold?: boolean; color?: string; style?: object }) {
  const c = useColors()
  return <Text style={[{ color: color ?? (muted ? c.muted : c.text), fontSize: small ? 12 : 15, fontWeight: bold ? '600' : '400' }, style]}>{children}</Text>
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors()
  return <View style={[{ backgroundColor: c.card, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 14, padding: 14, gap: 8 }, style]}>{children}</View>
}

export function Btn({ title, onPress, kind = 'primary', busy, disabled }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean }) {
  const c = useColors()
  const bg = kind === 'primary' ? c.accent : kind === 'danger' ? c.bad : 'transparent'
  const fg = kind === 'ghost' ? c.accent : '#FFFFFF'
  const off = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={{ minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: c.accent, opacity: off ? 0.55 : 1, paddingHorizontal: 16 }}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontWeight: '600', fontSize: 16 }}>{title}</Text>}
    </Pressable>
  )
}

export function Pill({ label, tone }: { label: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }) {
  const c = useColors()
  const col = tone === 'ok' ? c.ok : tone === 'warn' ? c.warn : tone === 'bad' ? c.bad : c.muted
  return (
    <View style={{ alignSelf: 'flex-start', borderRadius: 999, borderWidth: 1, borderColor: col, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ color: col, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </View>
  )
}

export const statusTone = (s?: string): 'ok' | 'warn' | 'bad' | 'muted' =>
  s === 'eligible' ? 'ok' : s === 'review' ? 'warn' : s === 'blocked' ? 'bad' : 'muted'

export function Row({ k, v, c: colors }: { k: string; v: string; c?: Colors }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: (colors ?? c).muted, fontSize: 13, flexShrink: 0 }}>{k}</Text>
      <Text style={{ color: (colors ?? c).text, fontSize: 13, flex: 1, textAlign: 'right' }} selectable>{v}</Text>
    </View>
  )
}

export function ErrorNote({ message }: { message: string | null }) {
  const c = useColors()
  if (!message) return null
  return <Text accessibilityLiveRegion="polite" style={{ color: c.bad, fontSize: 14 }}>{message}</Text>
}

export function Attribution() {
  const c = useColors()
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://www.coingecko.com/')}>
      <Text style={{ color: c.muted, fontSize: 11, textAlign: 'center' }}>Market data: CoinGecko · execution: Jupiter · chain: Solana</Text>
    </Pressable>
  )
}

export function Loading() {
  return <ActivityIndicator style={{ marginTop: 40 }} />
}

export const short = (s: string, n = 4) => (s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s)
