import { useColorScheme } from 'react-native'

/** ASSAY visual system v2. An assay tests metal for purity: deep indigo "ink", electric violet for action,
 *  and assay-gold for the hallmark moments (verdicts, premium highlights). */
export const palette = {
  ink: '#120C2B',
  violet: '#6B4EFF',
  violetLight: '#9B7BFF',
  gold: '#F5B73B',
  mint: '#19B38A',
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 12, md: 16, lg: 24, xl: 32, pill: 999 }
export const type = {
  display: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -0.8 },
  title: { fontSize: 24, fontWeight: '800' as const, letterSpacing: -0.4 },
  heading: { fontSize: 17, fontWeight: '700' as const },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  label: { fontSize: 13, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '500' as const, lineHeight: 17 },
  mono: { fontSize: 12, fontFamily: 'monospace' as const },
}

const light = {
  dark: false,
  bg: '#F3F1FB',
  bgAlt: '#E9E6F7',
  card: '#FFFFFF',
  cardAlt: '#F8F7FD',
  border: '#E3DFF3',
  text: '#16102F',
  muted: '#625D82',
  faint: '#9A96B8',
  primary: '#6B4EFF', // fills (buttons, active chips): white text on top
  accent: '#5A3DF0', // text/links/icons on light surfaces
  accentSoft: '#ECE8FF',
  onAccent: '#FFFFFF',
  gold: '#F5B73B',
  goldSoft: '#FFF1D2',
  warn: '#B5760B',
  warnSoft: '#FDF0D5',
  ok: '#0E8A68',
  okSoft: '#D9F4EA',
  bad: '#D23B52',
  badSoft: '#FCE4E8',
  hero: '#1B1148',
  heroGrad: ['#2B1A8F', '#5B3DF5', '#8E58FF'] as [string, string, string],
  onHero: '#FFFFFF',
  onHeroMuted: '#C9BFFF',
  glass: 'rgba(255,255,255,0.14)',
  tabBar: '#FFFFFF',
  shadow: 'rgba(60,35,160,0.16)',
}
const dark: typeof light = {
  dark: true,
  bg: '#0C0820',
  bgAlt: '#171134',
  card: '#181237',
  cardAlt: '#130E2C',
  border: '#2B2357',
  text: '#F7F5FF',
  muted: '#A8A3CC',
  faint: '#6F6A9A',
  primary: '#6B4EFF',
  accent: '#A995FF',
  accentSoft: '#271E5E',
  onAccent: '#FFFFFF',
  gold: '#F5B73B',
  goldSoft: '#3A2C0E',
  warn: '#F0B24F',
  warnSoft: '#3A2C12',
  ok: '#4FD6AA',
  okSoft: '#0F3A2E',
  bad: '#FF7F90',
  badSoft: '#401A26',
  hero: '#1B1148',
  heroGrad: ['#241673', '#4A2FD6', '#7C4DFF'] as [string, string, string],
  onHero: '#FFFFFF',
  onHeroMuted: '#BDB1FF',
  glass: 'rgba(255,255,255,0.12)',
  tabBar: '#1C1540',
  shadow: 'rgba(0,0,0,0.5)',
}

export function useColors() {
  return useColorScheme() === 'dark' ? dark : light
}
export type Colors = ReturnType<typeof useColors>
