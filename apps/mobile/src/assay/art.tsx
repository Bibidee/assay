import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient as SvgGrad, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg'

/** Banknote-style guilloche rosette: rotated ellipses in gold hairlines. Pure SVG, no assets. */
export function Guilloche({ size = 300, opacity = 0.35, n = 22 }: { size?: number; opacity?: number; n?: number }) {
  const c = size / 2
  return (
    <Svg pointerEvents="none" width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ opacity }}>
      <Defs>
        <RadialGradient id="gfade" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FFD98A" stopOpacity="0.9" />
          <Stop offset="1" stopColor="#B8892B" stopOpacity="0.2" />
        </RadialGradient>
      </Defs>
      {Array.from({ length: n }, (_, i) => (
        <Ellipse key={i} cx={c} cy={c} rx={c * 0.96} ry={c * 0.34} stroke="url(#gfade)" strokeWidth={0.9} fill="none" transform={`rotate(${(180 / n) * i} ${c} ${c})`} />
      ))}
      <Circle cx={c} cy={c} r={c * 0.97} stroke="#E8B84A" strokeOpacity={0.5} strokeWidth={1} fill="none" />
    </Svg>
  )
}

/** Three gold ingots stacked — the hero illustration. */
export function IngotStack({ width = 260 }: { width?: number }) {
  const h = width * 0.78
  const ingot = (x: number, y: number, w: number, id: string) => {
    const d = w * 0.22, hh = w * 0.3
    return (
      <G key={id}>
        <Polygon points={`${x + d},${y} ${x + w - d},${y} ${x + w},${y + hh} ${x},${y + hh}`} fill={`url(#front${id})`} />
        <Polygon points={`${x + d},${y} ${x + w - d},${y} ${x + w - d - 6},${y - hh * 0.32} ${x + d + 6},${y - hh * 0.32}`} fill="#FFE8B0" />
        <Polygon points={`${x + d + 6},${y - hh * 0.32} ${x + w - d - 6},${y - hh * 0.32} ${x + w - d},${y} ${x + d},${y}`} fill={`url(#top${id})`} />
        <Line x1={x + w * 0.2} y1={y + hh * 0.5} x2={x + w * 0.8} y2={y + hh * 0.5} stroke="#7A5A14" strokeOpacity={0.5} strokeWidth={1.5} />
        <Path d={`M${x + w / 2} ${y + hh * 0.18} l${w * 0.07} ${hh * 0.15} l-${w * 0.07} ${hh * 0.15} l-${w * 0.07} -${hh * 0.15} z`} fill="#7A5A14" fillOpacity={0.55} />
      </G>
    )
  }
  const w = width * 0.62
  return (
    <Svg pointerEvents="none" width={width} height={h} viewBox={`0 0 ${width} ${h}`}>
      <Defs>
        {['a', 'b', 'c'].map((id) => (
          <G key={id}>
            <SvgGrad id={`front${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#F9D77C" />
              <Stop offset="1" stopColor="#B8892B" />
            </SvgGrad>
            <SvgGrad id={`top${id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#FFF1C4" />
              <Stop offset="1" stopColor="#E8B84A" />
            </SvgGrad>
          </G>
        ))}
        <RadialGradient id="halo" cx="50%" cy="55%" r="55%">
          <Stop offset="0" stopColor="#E8B84A" stopOpacity="0.35" />
          <Stop offset="1" stopColor="#E8B84A" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={h} fill="url(#halo)" />
      {ingot(width * 0.19, h * 0.72, w, 'a')}
      {ingot(width * 0.02, h * 0.5, w * 0.82, 'b')}
      {ingot(width * 0.3, h * 0.3, w * 0.82, 'c')}
    </Svg>
  )
}

/** Hallmark seal: serrated ring, inner ring, status glyph. Colour follows the verdict. */
export function Seal({ size = 76, color = '#E8B84A', glyph = 'check' }: { size?: number; color?: string; glyph?: 'check' | 'warn' | 'x' | 'q' }) {
  const c = size / 2
  const ticks = Array.from({ length: 36 }, (_, i) => i)
  const g = glyph === 'check' ? `M${c - size * 0.15} ${c + 1} L${c - size * 0.04} ${c + size * 0.12} L${c + size * 0.17} ${c - size * 0.12}` : glyph === 'x' ? `M${c - size * 0.12} ${c - size * 0.12} L${c + size * 0.12} ${c + size * 0.12} M${c + size * 0.12} ${c - size * 0.12} L${c - size * 0.12} ${c + size * 0.12}` : glyph === 'warn' ? `M${c} ${c - size * 0.16} L${c} ${c + size * 0.03} M${c} ${c + size * 0.13} L${c} ${c + size * 0.14}` : `M${c - size * 0.07} ${c - size * 0.1} Q${c} ${c - size * 0.2} ${c + size * 0.08} ${c - size * 0.08} Q${c + size * 0.08} ${c} ${c} ${c + size * 0.03} M${c} ${c + size * 0.13} L${c} ${c + size * 0.14}`
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {ticks.map((i) => (
        <Line key={i} x1={c} y1={1.5} x2={c} y2={size * 0.07} stroke={color} strokeWidth={size * 0.022} strokeLinecap="round" transform={`rotate(${i * 10} ${c} ${c})`} />
      ))}
      <Circle cx={c} cy={c} r={c * 0.8} stroke={color} strokeWidth={1.5} fill={color} fillOpacity={0.1} />
      <Circle cx={c} cy={c} r={c * 0.64} stroke={color} strokeOpacity={0.5} strokeWidth={1} fill="none" />
      <Path d={g} stroke={color} strokeWidth={size * 0.06} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  )
}

/** Single coin for banners and empty states. */
export function Coin({ size = 64 }: { size?: number }) {
  const c = size / 2
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Defs>
        <SvgGrad id="coin" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFE8A8" />
          <Stop offset="1" stopColor="#C8962E" />
        </SvgGrad>
      </Defs>
      <Circle cx={c} cy={c} r={c - 1} fill="url(#coin)" />
      <Circle cx={c} cy={c} r={c * 0.74} stroke="#7A5A14" strokeOpacity={0.5} strokeWidth={1.5} fill="none" />
      <Path d={`M${c} ${c * 0.52} L${c * 1.4} ${c} L${c} ${c * 1.48} L${c * 0.6} ${c} Z`} fill="#7A5A14" fillOpacity={0.55} />
    </Svg>
  )
}
