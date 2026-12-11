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

/** Hallmark: nested diamonds with a status glyph. Colour follows the verdict. */
export function Seal({ size = 76, color = '#F2B63C', glyph = 'check' }: { size?: number; color?: string; glyph?: 'check' | 'warn' | 'x' | 'q' }) {
  const c = size / 2
  const d = (r: number) => `${c},${c - r} ${c + r},${c} ${c},${c + r} ${c - r},${c}`
  const g = glyph === 'check' ? `M${c - size * 0.13} ${c + 1} L${c - size * 0.03} ${c + size * 0.1} L${c + size * 0.15} ${c - size * 0.1}` : glyph === 'x' ? `M${c - size * 0.1} ${c - size * 0.1} L${c + size * 0.1} ${c + size * 0.1} M${c + size * 0.1} ${c - size * 0.1} L${c - size * 0.1} ${c + size * 0.1}` : glyph === 'warn' ? `M${c} ${c - size * 0.14} L${c} ${c + size * 0.03} M${c} ${c + size * 0.11} L${c} ${c + size * 0.12}` : `M${c - size * 0.06} ${c - size * 0.09} Q${c} ${c - size * 0.18} ${c + size * 0.07} ${c - size * 0.07} Q${c + size * 0.07} ${c} ${c} ${c + size * 0.03} M${c} ${c + size * 0.11} L${c} ${c + size * 0.12}`
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Polygon points={d(c - 2)} stroke={color} strokeWidth={2} fill={color} fillOpacity={0.12} strokeLinejoin="miter" />
      <Polygon points={d(c * 0.72)} stroke={color} strokeOpacity={0.55} strokeWidth={1.2} fill="none" />
      <Path d={g} stroke={color} strokeWidth={size * 0.06} strokeLinecap="square" strokeLinejoin="miter" fill="none" />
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
          <Polygon points="160,0 160,120 40,0" fill={a} />
          <Polygon points="160,160 70,160 160,70" fill={b} />
          <Rect x="40" y="26" width="22" height="22" fill={c} transform="rotate(45 51 37)" />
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
          {Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_, q) => <Rect key={`${r}${q}`} x={28 + q * 34} y={28 + r * 34} width={(r + q) % 3 === 0 ? 16 : 9} height={(r + q) % 3 === 0 ? 16 : 9} fill={(r + q) % 3 === 0 ? b : a} transform={`rotate(45 ${36 + q * 34} ${36 + r * 34})`} />))}
        </G>
      ) : (
        <G>
          <Polygon points="100,0 160,60 100,120 40,60" fill="none" stroke={a} strokeWidth="3" />
          <Polygon points="100,22 138,60 100,98 62,60" fill="none" stroke={a} strokeWidth="3" />
          <Polygon points="100,44 116,60 100,76 84,60" fill={b} />
          <Polygon points="160,160 160,100 100,160" fill={c} />
        </G>
      )}
    </Svg>
  )
}

/** Hero-block ornament: a faceted gem cut in flat violet tints, one gold facet. Angular on purpose. */
export function HeroGeo({ size = 300 }: { size?: number; tint?: string }) {
  // Crown-cut diamond: girdle y=110, table y=60, culet at the bottom.
  const P = { a: [90, 60], b: [210, 60], c: [290, 110], d: [200, 280], e: [10, 110], f: [150, 110], g: [115, 110], h: [185, 110] } as const
  const pt = (...k: (keyof typeof P)[]) => k.map((x) => P[x].join(',')).join(' ')
  return (
    <Svg pointerEvents="none" width={size} height={size} viewBox="0 0 300 300">
      <Polygon points={pt('a', 'b', 'h', 'g')} fill="#7C63FF" />
      <Polygon points={pt('e', 'a', 'g')} fill="#5B3DF5" />
      <Polygon points={pt('b', 'c', 'h')} fill="#4A2FE0" />
      <Polygon points="10,110 115,110 150,110 100,200" fill="#6A4FFA" />
      <Polygon points={`10,110 150,110 ${P.d.join(',')}`} fill="#5035E8" />
      <Polygon points={`150,110 290,110 ${P.d.join(',')}`} fill="#3E27C9" />
      <Polygon points={`115,110 185,110 150,110 ${P.d.join(',')}`} fill="#F2B63C" fillOpacity={0.0} />
      <Polygon points="115,110 185,110 150,230" fill="#F2B63C" />
      <Polygon points={pt('a', 'b', 'c', 'd', 'e')} stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth="1.2" fill="none" />
      <Line x1="10" y1="110" x2="290" y2="110" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth="1.2" />
    </Svg>
  )
}
