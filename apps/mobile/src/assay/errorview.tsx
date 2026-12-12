import { View } from 'react-native'
import { Btn, T } from '@/assay/ui'
import { Text } from '@/assay/text'
import { useColors } from '@/assay/theme'

/** Route error boundary: a recoverable JavaScript error shows this screen instead of closing the app. No financial state is touched. */
export function AssayErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const c = useColors()
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, padding: 24, justifyContent: 'center', gap: 14 }}>
      <Text style={{ color: c.text, fontSize: 22, fontWeight: '800' }}>This screen hit a problem</Text>
      <T muted>Nothing was sent and no funds were affected. Try again; if it keeps happening, copy the detail below into your report.</T>
      <T small muted>{String(error?.message ?? error).slice(0, 300)}</T>
      <Btn title="Try again" onPress={() => { void retry() }} />
    </View>
  )
}
