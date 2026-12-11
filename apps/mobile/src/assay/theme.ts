import { useColorScheme } from 'react-native'

/** ASSAY visual system v4 — "midnight violet & champagne gold". Deep indigo surfaces, a single refined violet for action,
 *  gold used sparingly as the hallmark accent (hairlines, seals, highlights). Serif (Fraunces) for numbers and headlines. */
export const palette = { ink: '#120C2B', violet: '#5B3DF5', gold: '#E2AE3D', goldLight: '#F6D98A', mint: '#19B38A' }

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 }
export const type = {
  display: { fontSize: 34, fontWeight: '700' as const, letterSpacing: -0.8 },
  title: { fontSize: 26, fontWeight: '700' as const, letterSpacing: -0.4 },
  heading: { fontSize: 17, fontWeight: '700' as const },
  body: { fontSize: 15, fontWeight: '500' as const, lineHeight: 22 },
  label: { fontSize: 13, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '500' as const, lineHeight: 17 },
  mono: { fontSize: 12, fontFamily: 'monospace' as const },
}

const light = {
  dark: false,
  bg: '#F6F3EC',
  bgAlt: '#EBE6DA',
  card: '#FFFFFF',
  cardAlt: '#FBF9F4',
  border: '#E0D9C9',
  text: '#17112E',
  muted: '#625C80',
  faint: '#9893B5',
  primary: '#5B3DF5',
  accent: '#4B2FD6',
  accentSoft: '#ECE8FF',
  onAccent: '#FFFFFF',
  gold: '#F2B63C',
  goldText: '#8F6508',
  mint: '#16C79A',
  goldSoft: '#FBF0D4',
  warn: '#A8700A',
  warnSoft: '#FBEFD3',
  ok: '#0E8A68',
  okSoft: '#D9F4EA',
  bad: '#CC3A50',
  badSoft: '#FBE3E7',
  hero: '#3F26D0',
  heroGrad: ['#3F26D0', '#3F26D0', '#3F26D0'] as [string, string, string],
  onHero: '#FFFFFF',
  onHeroMuted: '#CFC6FF',
  glass: 'rgba(255,255,255,0.12)',
  tabBar: '#F6F3EC',
  glow: '#F6F3EC',
  shadow: 'rgba(50,30,150,0.14)',
}
const dark: typeof light = {
  dark: true,
  bg: '#0A0716',
  bgAlt: '#15112B',
  card: '#110D22',
  cardAlt: '#0E0B1C',
  border: '#2A2445',
  text: '#F6F3FF',
  muted: '#A9A4CE',
  faint: '#6E69A0',
  primary: '#6B4EFF',
  accent: '#B7A6FF',
  accentSoft: '#261D5E',
  onAccent: '#1A1050',
  gold: '#F2B63C',
  mint: '#3FE0B2',
  goldText: '#F0C766',
  goldSoft: '#33270F',
  warn: '#F0B24F',
  warnSoft: '#3A2C12',
  ok: '#4FD6AA',
  okSoft: '#0F3A2E',
  bad: '#FF8696',
  badSoft: '#401A26',
  hero: '#3A22C8',
  heroGrad: ['#3A22C8', '#3A22C8', '#3A22C8'] as [string, string, string],
  onHero: '#FFFFFF',
  onHeroMuted: '#C2B8FF',
  glass: 'rgba(255,255,255,0.1)',
  tabBar: '#0A0716',
  glow: '#0A0716',
  shadow: 'rgba(0,0,0,0.5)',
}

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light
}
export type Colors = typeof light
