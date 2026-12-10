import { useMemo } from 'react'
import Svg, { Rect } from 'react-native-svg'
import qrcode from 'qrcode-generator'

/** Local QR rendering: the payload never leaves the device. */
export function QrCode({ value, size = 200 }: { value: string; size?: number }) {
  const cells = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(value)
    q.make()
    const n = q.getModuleCount()
    const out: { x: number; y: number }[] = []
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) out.push({ x, y })
    return { n, out }
  }, [value])
  const quiet = 4
  const total = cells.n + quiet * 2
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${total} ${total}`} accessibilityLabel="Payment QR code">
      <Rect x={0} y={0} width={total} height={total} fill="#FFFFFF" />
      {cells.out.map((c) => <Rect key={`${c.x}-${c.y}`} x={c.x + quiet} y={c.y + quiet} width={1} height={1} fill="#142539" />)}
    </Svg>
  )
}
