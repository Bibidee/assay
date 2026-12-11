/** ASSAY visual system v3 — "dark luxe gold". An assay tests metal for purity, and the hallmark is the stamp of a pass.
 *  Warm black surfaces, ivory type, one metal accent (gold). Editorial serif (Fraunces) for numbers and headlines,
 *  Manrope for text. The app is dark by design in both system modes. */
export const palette = { ink: '#0A0A0C', gold: '#E8B84A', goldLight: '#FFD98A', goldDeep: '#B8892B', ivory: '#F5F0E6', mint: '#5ED3A0' }

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 12, md: 16, lg: 24, xl: 30, pill: 999 }
export const type = {
  display: { fontSize: 34, fontWeight: '700' as const, letterSpacing: -0.8 },
  title: { fontSize: 26, fontWeight: '700' as const, letterSpacing: -0.4 },
  heading: { fontSize: 17, fontWeight: '700' as const },
  body: { fontSize: 15, fontWeight: '500' as const, lineHeight: 22 },
  label: { fontSize: 13, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '500' as const, lineHeight: 17 },
  mono: { fontSize: 12, fontFamily: 'monospace' as const },
}

const dark = {
  dark: true,
  bg: '#09090B',
  bgAlt: '#17151A',
  card: '#131216',
  cardAlt: '#0F0E12',
  border: '#2A2620',
  text: '#F5F0E6',
  muted: '#A8A090',
  faint: '#6F695C',
  primary: '#E8B84A',
  accent: '#E8B84A',
  accentSoft: 'rgba(232,184,74,0.13)',
  onAccent: '#1A1203',
  gold: '#E8B84A',
  goldSoft: 'rgba(232,184,74,0.13)',
  warn: '#FF9F5A',
  warnSoft: 'rgba(255,159,90,0.14)',
  ok: '#5ED3A0',
  okSoft: 'rgba(94,211,160,0.14)',
  bad: '#FF7A6B',
  badSoft: 'rgba(255,122,107,0.15)',
  hero: '#17130A',
  heroGrad: ['#2A200C', '#16120A', '#0C0B08'] as [string, string, string],
  onHero: '#F5F0E6',
  onHeroMuted: '#B9AF98',
  glass: 'rgba(245,240,230,0.07)',
  tabBar: '#151317',
  shadow: 'rgba(0,0,0,0.6)',
}
export type Colors = typeof dark
export function useColors(): Colors {
  return dark
}
