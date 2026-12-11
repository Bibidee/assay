import { useState, type ReactNode } from 'react'
import { Image, Linking, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native'
import { Text } from './text'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, space, type, useColors, type Colors } from './theme'
import Svg, { Circle, Path } from 'react-native-svg'
import { Coin, Guilloche, Seal } from './art'
import { ScrollView as HScroll } from 'react-native'

type Tone = 'ok' | 'warn' | 'bad' | 'muted' | 'accent'
const toneOf = (c: Colors, t: Tone) =>
  t === 'ok' ? { fg: c.ok, bg: c.okSoft } : t === 'warn' ? { fg: c.warn, bg: c.warnSoft } : t === 'bad' ? { fg: c.bad, bg: c.badSoft } : t === 'accent' ? { fg: c.accent, bg: c.accentSoft } : { fg: c.muted, bg: c.bgAlt }

export const short = (s: string, n = 4) => (s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s)
export const statusTone = (s?: string): Tone => (s === 'eligible' ? 'ok' : s === 'review' ? 'warn' : s === 'blocked' ? 'bad' : 'muted')

/** Page shell. `title` renders a large header under the status bar (tab screens); stack screens use the native header. */
export function Screen({ children, title, subtitle, right, scroll = true, large = false }: { children: ReactNode; title?: string; subtitle?: string; right?: ReactNode; scroll?: boolean; large?: boolean }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const body = (
    <View style={{ paddingHorizontal: space.lg, paddingTop: large ? insets.top + space.md : space.md, paddingBottom: large ? 132 : space.xxl, gap: space.lg }}>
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
  const glow = <LinearGradient pointerEvents="none" colors={[c.glow, c.bg]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 320 }} />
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
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 18, height: 2, backgroundColor: c.gold, borderRadius: 1 }} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.3 }}>{children}</Text>
      </View>
      {action}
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
  const base: ViewStyle = { backgroundColor: t ? t.bg : c.card, borderColor: c.dark && !t ? c.border : 'transparent', borderWidth: c.dark && !t ? 1 : 0, borderRadius: radius.lg, padding: padded ? space.lg : 0, gap: space.sm, shadowColor: c.shadow, shadowOpacity: c.dark ? 0 : 1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: c.dark ? 0 : 3 }
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [base, { opacity: pressed ? 0.9 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }, style]}>{children}</Pressable>
  ) : (
    <View style={[base, style]}>{children}</View>
  )
}

/** Hero card: warm black with a gold hairline and a banknote-style guilloche rosette. */
export function Hero({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors()
  return (
    <LinearGradient colors={c.heroGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: radius.xl, padding: space.xl, gap: space.sm, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(240,199,102,0.45)' }, style]}>
      <HeroArt />
      {children}
    </LinearGradient>
  )
}
export function HeroArt() {
  return <View pointerEvents="none" style={{ position: 'absolute', right: -110, top: -110 }}><Guilloche size={320} opacity={0.4} /></View>
}

export function Btn({ title, onPress, kind = 'primary', busy, disabled, icon, small }: { title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean; icon?: ReactNode; small?: boolean }) {
  const c = useColors()
  const off = disabled || busy
  const fg = kind === 'primary' || kind === 'danger' ? '#FFFFFF' : c.accent
  const solid = kind === 'secondary' ? c.accentSoft : kind === 'danger' ? c.bad : 'transparent'
  const inner = (
    <>
      {icon}
      <Text style={{ color: fg, fontWeight: '800', fontSize: small ? 14 : 16, letterSpacing: 0.2 }}>{busy ? 'Working…' : title}</Text>
    </>
  )
  const box: ViewStyle = { minHeight: small ? 44 : 56, borderRadius: small ? radius.md : 20, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: small ? space.lg : space.xl }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: off ? 0.5 : 1, transform: [{ scale: pressed ? 0.975 : 1 }] })}
    >
      {kind === 'primary' ? (
        <LinearGradient colors={['#7A5CFF', '#4F33E0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[box, { shadowColor: '#5B3DF5', shadowOpacity: off ? 0 : 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: off ? 0 : 4 }]}>{inner}</LinearGradient>
      ) : (
        <View style={[box, { backgroundColor: solid, borderWidth: kind === 'ghost' ? 1.5 : 0, borderColor: c.border }]}>{inner}</View>
      )}
    </Pressable>
  )
}

export function Pill({ label, tone, dot }: { label: string; tone: Tone; dot?: boolean }) {
  const c = useColors()
  const t = toneOf(c, tone)
  return (
    <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, backgroundColor: t.bg, paddingHorizontal: 12, paddingVertical: 5 }}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.fg }} /> : null}
      <Text style={{ color: t.fg, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </View>
  )
}

export function Segmented<K extends string>({ value, options, onChange }: { value: K; options: [K, string][]; onChange: (k: K) => void }) {
  const c = useColors()
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.dark ? c.bgAlt : '#E6E1F6', borderRadius: radius.pill, padding: 4 }}>
      {options.map(([k, label]) => {
        const on = k === value
        return (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(k)} style={{ flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? c.primary : 'transparent' }}>
            <Text style={{ color: on ? '#FFFFFF' : c.muted, fontWeight: '700', fontSize: 14 }}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Token image from CoinGecko with an initials fallback (never a blank gap). */
export function Avatar({ uri, label, size = 40 }: { uri?: string | null; label?: string; size?: number }) {
  const c = useColors()
  const [bad, setBad] = useState(false)
  const initials = (label ?? '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?'
  if (uri && !bad) return <Image accessibilityIgnoresInvertColors source={{ uri }} onError={() => setBad(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.bgAlt }} />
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderWidth: 1.5, borderColor: c.border, borderRadius: radius.md + 2, paddingHorizontal: space.lg, minHeight: 56 }}>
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
        <Text numberOfLines={2} style={[type.heading, { color: c.text, fontSize: 16 }]}>{title}</Text>
        {subtitle ? <Text numberOfLines={2} style={[type.caption, { color: c.muted }]}>{subtitle}</Text> : null}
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
    <View style={{ width: size + 22, height: size + 22, borderRadius: 16, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size} color={t.fg} />
    </View>
  )
}

/** Quick action: gold-ringed disc with a gold glyph. `grad` kept for API compatibility. */
export function ActionTile({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; grad?: [string, string] }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 9, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <LinearGradient colors={['#3A27B5', '#1B1050']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1.2, borderColor: 'rgba(240,199,102,0.75)' }}>
        <Ionicons name={icon} size={27} color="#F6D98A" />
      </LinearGradient>
      <Text numberOfLines={1} style={{ color: c.text, fontSize: 12.5, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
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

/** Coloured, illustrated promo card used in the Home carousel. */
export function Promo({ title, body, cta, onPress, colors, art, ink = '#FFFFFF', sub = 'rgba(255,255,255,0.8)', btnBg = '#FFFFFF', btnInk = '#111111', width }: { title: string; body: string; cta: string; onPress: () => void; colors: [string, string]; art: ReactNode; ink?: string; sub?: string; btnBg?: string; btnInk?: string; width: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => ({ width, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.xl, minHeight: 200, overflow: 'hidden', gap: space.sm }}>
        <View pointerEvents="none" style={{ position: 'absolute', right: -14, bottom: -10 }}>{art}</View>
        <Text style={{ color: ink, fontSize: 23, fontWeight: '700', maxWidth: '62%', lineHeight: 28 }}>{title}</Text>
        <Text style={{ color: sub, fontSize: 13, lineHeight: 19, maxWidth: '58%', fontWeight: '600' }}>{body}</Text>
        <View style={{ alignSelf: 'flex-start', marginTop: 8, backgroundColor: btnBg, borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 11 }}>
          <Text style={{ color: btnInk, fontWeight: '800', fontSize: 13 }}>{cta}</Text>
        </View>
      </LinearGradient>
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
            <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: c.gold, backgroundColor: c.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: c.dark ? c.gold : c.goldText, fontSize: 13, fontWeight: '800' }}>{i + 1}</Text>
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
