import { Text as RNText, StyleSheet, type TextProps } from 'react-native'

/** Maps fontWeight onto the bundled font families (RN can't pick a weight of a custom family itself).
 *  Large text (>= 24) uses the display face (Fraunces serif); everything else uses Manrope. */
const BODY: Record<string, string> = { '400': 'PJS_400', '500': 'PJS_500', '600': 'PJS_600', '700': 'PJS_700', '800': 'PJS_800' }
const DISPLAY: Record<string, string> = { '400': 'Sora_600', '500': 'Sora_600', '600': 'Sora_600', '700': 'Sora_700', '800': 'Sora_800' }

export function Text({ style, ...p }: TextProps) {
  const f = StyleSheet.flatten(style) ?? {}
  if (f.fontFamily) return <RNText maxFontSizeMultiplier={1.6} {...p} style={style} />
  const w = String(f.fontWeight ?? '400')
  const size = typeof f.fontSize === 'number' ? f.fontSize : 15
  const fam = (size >= 24 ? DISPLAY : BODY)[w] ?? BODY['400']
  return <RNText maxFontSizeMultiplier={1.6} {...p} style={[style, { fontFamily: fam, fontWeight: "normal" }]} />
}
export const FONT = { body: 'PJS_500', bodyBold: 'PJS_700' }
