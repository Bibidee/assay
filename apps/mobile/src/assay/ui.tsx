import { useState, type ReactNode } from 'react'
import { Image, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native'
import { Text } from './text'
import { LinearGradient } from 'expo-linear-gradient'
import { useSystemInsets } from './insets'
import { radius, space, type, useColors, type Colors } from './theme'
import Svg, { Circle, Path } from 'react-native-svg'
import { Coin, Geo, Guilloche, Hatch, HeroGeo, Seal } from './art'
import { ScrollView as HScroll } from 'react-native'

type Tone = 'ok' | 'warn' | 'bad' | 'muted' | 'accent'
const toneOf = (c: Colors, t: Tone) =>
  t === 'ok' ? { fg: c.ok, bg: c.okSoft } : t === 'warn' ? { fg: c.warn, bg: c.warnSoft } : t === 'bad' ? { fg: c.bad, bg: c.badSoft } : t === 'accent' ? { fg: c.accent, bg: c.accentSoft } : { fg: c.muted, bg: c.bgAlt }

export const short = (s: string, n = 4) => (s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s)
export const statusTone = (s?: string): Tone => (s === 'eligible' ? 'ok' : s === 'review' ? 'warn' : s === 'blocked' ? 'bad' : 'muted')

/** Page shell. `title` renders a large header under the status bar (tab screens); stack screens use the native header. */
/** Height of the soft keyboard while it is open (0 otherwise). Used as extra scroll room so inputs and the actions under them stay reachable, with or without window resizing. */
function useKeyboardHeight(): number {
  const [h, setH] = useState(0)
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', (e) => setH(e.endCoordinates?.height ?? 0))
    const b = Keyboard.addListener('keyboardDidHide', () => setH(0))
    return () => { a.remove(); b.remove() }
  }, [])
  return h
}

/** Edge-to-edge Android can report a zero bottom inset (3-button bar, gesture pill); content must still scroll fully clear of the system bar. */
export const SAFE_MIN_ANDROID = 64

export function Screen({ children, title, subtitle, right, scroll = true, large = false }: { children: ReactNode; title?: string; subtitle?: string; right?: ReactNode; scroll?: boolean; large?: boolean }) {
  const c = useColors()
  const insets = useSystemInsets()
  const kb = useKeyboardHeight()
  // Bottom clearance = system navigation inset (never less than 24 even if a device reports none: three-button bars, gesture bars) + room for the keyboard when open.
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? SAFE_MIN_ANDROID : 24)
  const body = (
    <View style={{ paddingHorizontal: space.lg, paddingTop: large ? insets.top + space.md : space.md, paddingBottom: (large ? 120 : space.xxl) + bottomInset + kb, gap: space.lg }}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text accessibilityRole="header" style={[type.display, { color: c.text }]}>{title}</Text>
            {subtitle ? <Text style={[type.body, { color: c.muted }]}>{subtitle}</Text> : null}
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  )
  const glow = null
  return scroll ? (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {glow}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{body}</ScrollView>
    </View>
  ) : (
    <View style={{ flex: 1, backgroundColor: c.bg }}>{glow}{body}</View>
  )
}

export function H({ children }: { children: ReactNode }) {
  const c = useColors()
  return <Text accessibilityRole="header" style={[type.title, { color: c.text }]}>{children}</Text>
}
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const c = useColors()
  return (
    <View style={{ marginTop: space.xl, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 26, fontWeight: '700', letterSpacing: -0.6 }}>{children}</Text>
        {action}
      </View>
      <View style={{ height: 1.5, backgroundColor: c.text, opacity: 0.9 }} />
    </View>
  )
}
export function T({ children, muted, small, bold, color, style, mono, numberOfLines }: { children: ReactNode; muted?: boolean; small?: boolean; bold?: boolean; color?: string; style?: object; mono?: boolean; numberOfLines?: number }) {
  const c = useColors()
  return <Text numberOfLines={numberOfLines} style={[small ? type.caption : type.body, mono ? type.mono : null, { color: color ?? (muted ? c.muted : c.text), fontWeight: bold ? '700' : undefined }, style]}>{children}</Text>
}

export function Card({ children, style, tone, onPress, padded = true }: { children: ReactNode; style?: ViewStyle; tone?: Tone; onPress?: () => void; padded?: boolean }) {
  const c = useColors()
  const t = tone ? toneOf(c, tone) : null
  // padded={false} is a list group: no box, just hairline rules, so lists read as typography instead of stacked cards.
  const base: ViewStyle = padded
    ? { backgroundColor: t ? t.bg : c.card, borderColor: t ? 'transparent' : c.border, borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.sm }
    : { backgroundColor: 'transparent', borderTopWidth: 0, borderBottomWidth: 1, borderColor: c.border, gap: space.sm }
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style]}>{children}</Pressable>
  ) : (
    <View style={[base, style]}>{children}</View>
  )
}

/** Hero block: flat violet, sharp corners, one gold dot. Print-poster, not glass. */
export function Hero({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors()
  return (
    <View style={[{ backgroundColor: c.hero, borderRadius: radius.md, padding: space.xl, gap: space.sm, overflow: 'hidden', borderTopWidth: 3, borderTopColor: c.gold }, style]}>
      <HeroArt />
      {children}
    </View>
  )
}
export function HeroArt() {
  return <View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0 }}><Hatch width={150} height={190} /></View>
}

export function Btn({ title, onPress, kind = 'primary', busy, disabled, icon, small }: { title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean; icon?: ReactNode; small?: boolean }) {
  const c = useColors()
  const off = disabled || busy
  const bg = kind === 'primary' ? c.primary : kind === 'danger' ? c.bad : kind === 'secondary' ? c.accentSoft : 'transparent'
  const fg = kind === 'primary' || kind === 'danger' ? '#FFFFFF' : c.accent
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: small ? 44 : 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, backgroundColor: bg, borderWidth: kind === 'ghost' ? 1.5 : 0, borderColor: c.text, paddingHorizontal: small ? space.lg : space.xl, opacity: off ? 0.5 : pressed ? 0.88 : 1, transform: [{ translateY: pressed ? 1 : 0 }] })}
    >
      {icon}
      <Text style={{ color: kind === 'ghost' ? c.text : fg, fontWeight: '800', fontSize: small ? 14 : 16, letterSpacing: 0.2 }}>{busy ? 'Working…' : title}</Text>
    </Pressable>
  )
}

export function Pill({ label, tone, dot }: { label: string; tone: Tone; dot?: boolean }) {
  const c = useColors()
  const t = toneOf(c, tone)
  return (
    <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 7, backgroundColor: t.bg, paddingHorizontal: 9, paddingVertical: 5 }}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.fg }} /> : null}
      <Text style={{ color: t.fg, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.3 }}>{label}</Text>
    </View>
  )
}

export function Segmented<K extends string>({ value, options, onChange }: { value: K; options: [K, string][]; onChange: (k: K) => void }) {
  const c = useColors()
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.border }}>
      {options.map(([k, label]) => {
        const on = k === value
        return (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(k)} style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: on ? c.gold : 'transparent', marginBottom: -1 }}>
            <Text style={{ color: on ? c.text : c.faint, fontWeight: on ? '800' : '600', fontSize: 15 }}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Token image from CoinGecko with an initials fallback (never a blank gap). */
export function Avatar({ uri, fallbackUri, label, size = 40 }: { uri?: string | null; fallbackUri?: string | null; label?: string; size?: number }) {
  const c = useColors()
  // Remember WHICH urls failed: a new url (e.g. metadata arriving after a failed first load) is tried again, and a failed provider image falls back to the CoinGecko-by-mint image.
  const [bad, setBad] = useState<string[]>([])
  const [retried, setRetried] = useState<string[]>([])
  const pick = [uri, fallbackUri].find((u): u is string => !!u && !bad.includes(u))
  const initials = (label ?? '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?'
  if (pick) return <Image accessibilityIgnoresInvertColors source={{ uri: pick }} onError={() => { if (!retried.includes(pick)) { setRetried((r) => [...r, pick]); setTimeout(() => setBad((b) => b.filter((x) => x !== pick)), 2500) } setBad((b) => (b.includes(pick) ? b : [...b, pick])) }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.bgAlt }} />
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.accent, fontWeight: '800', fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  )
}

export function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: 2 }}>
      <Text style={[type.label, { color: c.muted, fontWeight: '500' }]}>{k}</Text>
      <Text selectable style={[type.label, { color: c.text, flex: 1, textAlign: 'right', fontWeight: strong ? '800' : '600' }]}>{v}</Text>
    </View>
  )
}

export function Divider() {
  const c = useColors()
  return <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: c.border, marginVertical: space.xs }} />
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: Tone }) {
  const c = useColors()
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[type.caption, { color: c.muted }]}>{label}</Text>
      <Text style={{ color: tone ? toneOf(c, tone).fg : c.text, fontSize: 18, fontWeight: '800' }}>{value}</Text>
    </View>
  )
}

export function ErrorNote({ message }: { message: string | null }) {
  const c = useColors()
  if (!message) return null
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.badSoft, borderRadius: radius.md, padding: space.md }}>
      <Text style={[type.body, { color: c.bad }]}>{message}</Text>
    </View>
  )
}

export function Notice({ children, tone = 'accent' }: { children: ReactNode; tone?: Tone }) {
  const c = useColors()
  const t = toneOf(c, tone)
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space.md }}>
      <Text style={[type.caption, { color: c.text }]}>{children}</Text>
    </View>
  )
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  const c = useColors()
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 20, height: 20, borderWidth: 3, borderColor: c.accent, borderRadius: 4, transform: [{ rotate: '45deg' }] }} />
      </View>
      <Text style={[type.heading, { color: c.text }]}>{title}</Text>
      <Text style={[type.body, { color: c.muted, textAlign: 'center' }]}>{body}</Text>
      {action}
    </View>
  )
}

/** Shimmer-free skeleton block (respects reduced motion by not animating). */
export function Skeleton({ h = 16, w = '100%' }: { h?: number; w?: number | `${number}%` }) {
  const c = useColors()
  return <View style={{ height: h, width: w, borderRadius: 8, backgroundColor: c.bgAlt }} />
}
export function Loading() {
  return (
    <View accessibilityLabel="Loading" style={{ gap: space.md }}>
      <Skeleton h={120} /><Skeleton h={64} /><Skeleton h={64} />
    </View>
  )
}

export function Attribution() {
  const c = useColors()
  return (
    <Pressable accessibilityRole="link" accessibilityLabel="Market data by CoinGecko" onPress={() => Linking.openURL('https://www.coingecko.com/')} style={{ alignItems: 'center', paddingVertical: space.md }}>
      <Text style={[type.caption, { color: c.faint }]}>Market data by <Text style={{ fontWeight: '800', color: c.muted }}>CoinGecko</Text> · routes by Jupiter · settled on Solana</Text>
    </Pressable>
  )
}

import { TextInput, type KeyboardTypeOptions } from 'react-native'
export function Input({ label, value, onChangeText, placeholder, keyboardType, suffix, autoCapitalize = 'none', icon, onSubmit, hideLabel }: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: KeyboardTypeOptions; suffix?: string; autoCapitalize?: 'none' | 'sentences'; icon?: React.ComponentProps<typeof Ionicons>['name']; onSubmit?: () => void; hideLabel?: boolean }) {
  const c = useColors()
  return (
    <View style={{ gap: 6 }}>
      {hideLabel ? null : <Text style={[type.label, { color: c.muted }]}>{label}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderWidth: 1.5, borderColor: c.text, borderRadius: radius.md, paddingHorizontal: space.lg, minHeight: 56 }}>
        {icon ? <Ionicons name={icon} size={20} color={c.faint} /> : null}
        <TextInput accessibilityLabel={label} onSubmitEditing={onSubmit} returnKeyType={onSubmit ? 'search' : undefined} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={c.faint} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={false} style={{ flex: 1, color: c.text, fontSize: 16, paddingVertical: 12, fontFamily: 'PJS_500' }} />
        {suffix ? <Text style={[type.label, { color: c.muted }]}>{suffix}</Text> : null}
      </View>
    </View>
  )
}

/** Tappable list row: left slot, title/subtitle, right slot. */
export function ListRow({ left, title, subtitle, right, onPress, last }: { left?: ReactNode; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; last?: boolean }) {
  const c = useColors()
  const inner = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth * 2, borderBottomColor: c.border, minHeight: 56 }}>
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={3} style={[type.heading, { color: c.text, fontSize: 16 }]}>{title}</Text>
        {subtitle ? <Text numberOfLines={6} style={[type.caption, { color: c.muted }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  )
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>{inner}</Pressable> : inner
}

import Ionicons from '@expo/vector-icons/Ionicons'
export function Icon({ name, size = 22, tone = 'accent' }: { name: React.ComponentProps<typeof Ionicons>['name']; size?: number; tone?: Tone }) {
  const c = useColors()
  const t = toneOf(c, tone)
  return (
    <View style={{ width: size + 20, height: size + 20, borderRadius: 12, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size} color={t.fg} />
    </View>
  )
}

/** Quick action: flat colour block, icon top-left, label bottom-left, arrow top-right. */
export function ActionTile({ icon, label, onPress, bg, fg }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; bg: string; fg: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flex: 1, minHeight: 104, backgroundColor: bg, borderRadius: radius.lg, padding: space.lg, justifyContent: 'space-between', transform: [{ translateY: pressed ? 1 : 0 }], opacity: pressed ? 0.9 : 1 })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Ionicons name={icon} size={26} color={fg} />
        <Ionicons name="arrow-forward" size={18} color={fg} />
      </View>
      <Text numberOfLines={1} style={{ color: fg, fontSize: 17, fontWeight: '800', letterSpacing: -0.2 }}>{label}</Text>
    </Pressable>
  )
}
/** Small tile for secondary destinations. */
export function MiniTile({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={25} color={c.accent} />
      <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
    </Pressable>
  )
}
/** Feature banner: a gold panel with the ingot illustration. */
export function Banner({ title, body, cta, onPress }: { title: string; body: string; cta: string; onPress: () => void; grad?: [string, string]; dark?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <LinearGradient colors={['#FFE29A', '#E8B84A', '#C8962E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.xl, overflow: 'hidden', gap: space.sm, minHeight: 190 }}>
        <View pointerEvents="none" style={{ position: 'absolute', right: -50, bottom: -34, opacity: 0.45 }}><Guilloche size={230} opacity={0.9} n={16} /></View>
        <View pointerEvents="none" style={{ position: 'absolute', right: -16, bottom: -6 }}><Coin size={84} /></View>
        <Text style={{ color: '#2A1B00', fontSize: 24, fontWeight: '800', maxWidth: '70%', lineHeight: 29 }}>{title}</Text>
        <Text style={{ color: '#4A3510', fontSize: 13, lineHeight: 19, maxWidth: '66%', fontWeight: '600' }}>{body}</Text>
        <View style={{ alignSelf: 'flex-start', marginTop: 8, backgroundColor: '#1A1203', borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 11 }}>
          <Text style={{ color: '#F5D27A', fontWeight: '800', fontSize: 13 }}>{cta}</Text>
        </View>
      </LinearGradient>
    </Pressable>
  )
}

/** Poster card for the Home carousel: flat colour, geometric art, serif headline, text CTA. */
export function Promo({ title, body, cta, onPress, bg, ink, art, width }: { title: string; body: string; cta: string; onPress: () => void; bg: string; ink: string; art: ReactNode; width: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => ({ width, backgroundColor: bg, borderRadius: radius.xl, padding: space.xl, minHeight: 220, overflow: 'hidden', justifyContent: 'space-between', opacity: pressed ? 0.92 : 1 })}>
      <View pointerEvents="none" style={{ position: 'absolute', right: -18, top: -14 }}>{art}</View>
      <View />
      <View style={{ gap: 6 }}>
        <Text style={{ color: ink, fontSize: 25, fontWeight: '700', lineHeight: 30, letterSpacing: -0.5, maxWidth: '80%' }}>{title}</Text>
        <Text style={{ color: ink, opacity: 0.78, fontSize: 13, lineHeight: 19, fontWeight: '600', maxWidth: '78%' }}>{body}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
          <Text style={{ color: ink, fontWeight: '800', fontSize: 13.5, textDecorationLine: 'underline' }}>{cta}</Text>
          <Ionicons name="arrow-forward" size={15} color={ink} />
        </View>
      </View>
    </Pressable>
  )
}
export function HRow({ children, snap }: { children: ReactNode; snap?: number }) {
  return <HScroll horizontal showsHorizontalScrollIndicator={false} snapToInterval={snap} decelerationRate="fast" contentContainerStyle={{ gap: space.md, paddingRight: space.lg }} style={{ marginHorizontal: -space.lg }} {...{ contentInset: undefined }}><View style={{ width: space.lg - space.md }} />{children}</HScroll>
}
export const Chevron = () => {
  const c = useColors()
  return <Ionicons name="chevron-forward" size={18} color={c.faint} />
}

export const fmtUsd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`


/** Soft entrance: fade + rise. Skips animation when the OS asks for reduced motion. */
import { Animated, AccessibilityInfo } from 'react-native'
import { useEffect, useRef } from 'react'
export function FadeIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    let live = true
    AccessibilityInfo.isReduceMotionEnabled().then((r) => {
      if (!live) return
      if (r) v.setValue(1)
      else Animated.timing(v, { toValue: 1, duration: 520, delay, useNativeDriver: true }).start()
    }).catch(() => v.setValue(1))
    return () => { live = false }
  }, [v, delay])
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>{children}</Animated.View>
}

/** Vertical step guide with a gold spine. */
export function Steps({ items }: { items: { title: string; body: string }[] }) {
  const c = useColors()
  return (
    <View>
      {items.map((it, i) => (
        <View key={it.title} style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#1B1230', fontSize: 13, fontWeight: '800' }}>{i + 1}</Text>
            </View>
            {i < items.length - 1 ? <View style={{ width: 1.5, flex: 1, minHeight: 22, backgroundColor: c.gold, opacity: 0.35, marginVertical: 3 }} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: i < items.length - 1 ? space.lg : 0, gap: 2 }}>
            <Text style={{ color: c.text, fontSize: 15, fontWeight: '800' }}>{it.title}</Text>
            <Text style={{ color: c.muted, fontSize: 13, lineHeight: 19 }}>{it.body}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}
