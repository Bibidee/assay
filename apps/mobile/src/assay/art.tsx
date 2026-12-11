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

/** Shield with a check: the "evidence" illustration. */
export function ShieldArt({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <SvgGrad id="sh" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#F6D98A" />
          <Stop offset="1" stopColor="#C8962E" />
        </SvgGrad>
        <RadialGradient id="shh" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#F6D98A" stopOpacity="0.4" />
          <Stop offset="1" stopColor="#F6D98A" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx="60" cy="60" r="58" fill="url(#shh)" />
      <Path d="M60 12 L98 26 V58 C98 82 82 98 60 108 C38 98 22 82 22 58 V26 Z" fill="url(#sh)" />
      <Path d="M60 12 L98 26 V58 C98 82 82 98 60 108 Z" fill="#000" fillOpacity="0.14" />
      <Path d="M42 60 L55 73 L80 46" stroke="#2A1B00" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  )
}

/** Vault door: the "earn" illustration. */
export function VaultArt({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <SvgGrad id="vt" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#B9A8FF" />
          <Stop offset="1" stopColor="#5B3DF5" />
        </SvgGrad>
      </Defs>
      <Rect x="10" y="14" width="100" height="92" rx="18" fill="url(#vt)" />
      <Circle cx="60" cy="60" r="31" fill="#1B1148" fillOpacity="0.55" />
      <Circle cx="60" cy="60" r="31" stroke="#E8B84A" strokeWidth="3" fill="none" />
      <Circle cx="60" cy="60" r="8" fill="#E8B84A" />
      {Array.from({ length: 8 }, (_, i) => (
        <Line key={i} x1="60" y1="60" x2="60" y2="36" stroke="#E8B84A" strokeWidth="3" strokeLinecap="round" transform={`rotate(${i * 45} 60 60)`} />
      ))}
      <Rect x="104" y="40" width="6" height="14" rx="3" fill="#E8B84A" />
      <Rect x="104" y="66" width="6" height="14" rx="3" fill="#E8B84A" />
    </Svg>
  )
}

/** QR/scan illustration for the pay promo. */
export function ScanArt({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <SvgGrad id="sc" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#F6D98A" />
          <Stop offset="1" stopColor="#C8962E" />
        </SvgGrad>
      </Defs>
      <Rect x="14" y="14" width="92" height="92" rx="20" fill="url(#sc)" />
      <Path d="M32 48 V36 a4 4 0 0 1 4 -4 H48 M72 32 H84 a4 4 0 0 1 4 4 V48 M88 72 V84 a4 4 0 0 1 -4 4 H72 M48 88 H36 a4 4 0 0 1 -4 -4 V72" stroke="#2A1B00" strokeWidth="6" strokeLinecap="round" fill="none" />
      <Rect x="46" y="46" width="12" height="12" rx="2" fill="#2A1B00" />
      <Rect x="62" y="46" width="12" height="12" rx="2" fill="#2A1B00" fillOpacity="0.6" />
      <Rect x="46" y="62" width="12" height="12" rx="2" fill="#2A1B00" fillOpacity="0.6" />
      <Rect x="62" y="62" width="12" height="12" rx="2" fill="#2A1B00" />
    </Svg>
  )
}


/** Flat poster geometry (no gradients, no glow). Four compositions that read as print, not "app template". */
export function Geo({ variant = 0, a = '#5B3DF5', b = '#F2B63C', c = '#14102B', size = 160 }: { variant?: number; a?: string; b?: string; c?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160">
      {variant === 0 ? (
        <G>
          <Circle cx="104" cy="58" r="56" fill={a} />
          <Path d="M158 150 A30 30 0 0 0 98 150 Z" fill={b} />
          <Circle cx="48" cy="34" r="12" fill={c} />
        </G>
      ) : variant === 1 ? (
        <G>
          <Rect x="70" y="20" width="26" height="140" fill={a} />
          <Rect x="102" y="52" width="26" height="108" fill={b} />
          <Rect x="134" y="84" width="26" height="76" fill={c} />
          <Circle cx="60" cy="130" r="26" fill={b} />
        </G>
      ) : variant === 2 ? (
        <G>
          {Array.from({ length: 5 }, (_, r) => Array.from({ length: 5 }, (_, q) => <Circle key={`${r}${q}`} cx={22 + q * 28} cy={22 + r * 28} r={(r + q) % 3 === 0 ? 8 : 4} fill={(r + q) % 3 === 0 ? b : a} />))}
        </G>
      ) : (
        <G>
          <Circle cx="110" cy="80" r="70" stroke={a} strokeWidth="3" fill="none" />
          <Circle cx="110" cy="80" r="48" stroke={a} strokeWidth="3" fill="none" />
          <Circle cx="110" cy="80" r="26" fill={b} />
          <Path d="M110 54 L136 80 L110 106 L84 80 Z" fill={c} />
        </G>
      )}
    </Svg>
  )
}

/** Engraved diagonal hatching for hero blocks: fine parallel lines that thicken toward one edge. No circles, no gradients. */
export function Hatch({ width = 160, height = 200 }: { width?: number; height?: number }) {
  const n = Math.ceil((width + height) / 9)
  return (
    <Svg pointerEvents="none" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {Array.from({ length: n }, (_, i) => {
        const x = i * 9
        const t = Math.min(1, x / (width + height))
        return <Line key={i} x1={x} y1={0} x2={x - height} y2={height} stroke="#9B86FF" strokeOpacity={0.12 + 0.38 * t} strokeWidth={0.8 + 1.6 * t} />
      })}
    </Svg>
  )
}
export function HeroGeo({ size = 300 }: { size?: number; tint?: string }) {
  return <Hatch width={size * 0.62} height={size * 0.62} />
}
