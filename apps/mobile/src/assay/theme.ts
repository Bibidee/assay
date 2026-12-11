import { useColorScheme } from 'react-native'

/** ASSAY visual system. An assay is a test of purity; the app's mark is a hallmark stamped on a verdict.
 *  Ink navy + glacier are the base, mineral blue is the action colour, amber is the "look closer" colour. */
export const palette = {
  ink: '#142539',
  inkDeep: '#0B1622',
  glacier: '#F4F7FA',
  mineral: '#275B83',
  amber: '#B47824',
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 10, md: 14, lg: 20, pill: 999 }
export const type = {
  display: { fontSize: 34, fontWeight: '800' as const, letterSpacing: -0.8 },
  title: { fontSize: 24, fontWeight: '800' as const, letterSpacing: -0.4 },
  heading: { fontSize: 17, fontWeight: '700' as const },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 21 },
  label: { fontSize: 13, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '500' as const, lineHeight: 16 },
  mono: { fontSize: 12, fontFamily: 'monospace' as const },
}

const light = {
  dark: false,
  bg: '#F4F7FA',
  bgAlt: '#E9EFF5',
  card: '#FFFFFF',
  cardAlt: '#F8FAFC',
  border: '#DCE4EC',
  text: '#142539',
  muted: '#5A6F86',
  faint: '#8FA1B4',
  accent: '#275B83',
  accentSoft: '#E3EEF6',
  onAccent: '#FFFFFF',
  warn: '#B47824',
  warnSoft: '#F8EEDC',
  ok: '#1F7A57',
  okSoft: '#DDF1E8',
  bad: '#B3372F',
  badSoft: '#F8E1DE',
  hero: '#142539',
  onHero: '#F4F7FA',
  onHeroMuted: '#9FB6CC',
  shadow: 'rgba(20,37,57,0.10)',
}
const dark: typeof light = {
  dark: true,
  bg: '#0B1622',
  bgAlt: '#101F30',
  card: '#13263A',
  cardAlt: '#102033',
  border: '#24405C',
  text: '#F4F7FA',
  muted: '#9FB3C6',
  faint: '#6F879E',
  accent: '#6FB1DC',
  accentSoft: '#173149',
  onAccent: '#0B1622',
  warn: '#E4A95A',
  warnSoft: '#3A2D17',
  ok: '#5CC49A',
  okSoft: '#12362B',
  bad: '#F08078',
  badSoft: '#3E1D1A',
  hero: '#13263A',
  onHero: '#F4F7FA',
  onHeroMuted: '#9FB6CC',
  shadow: 'rgba(0,0,0,0.4)',
}

export function useColors() {
  return useColorScheme() === 'dark' ? dark : light
}
export type Colors = ReturnType<typeof useColors>
