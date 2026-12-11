import { Pressable, View } from 'react-native'
import { Text } from '@/assay/text'
import { space, type, useColors } from './theme'

export function Toggle({ value, onChange, label, hint }: { value: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 }}>
      <View style={{ flex: 1 }}>
        <Text style={[type.heading, { color: c.text, fontSize: 15 }]}>{label}</Text>
        {hint ? <Text style={[type.caption, { color: c.muted }]}>{hint}</Text> : null}
      </View>
      <View style={{ width: 50, height: 30, borderRadius: 15, backgroundColor: value ? c.accent : c.border, padding: 3, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' }} />
      </View>
    </Pressable>
  )
}
