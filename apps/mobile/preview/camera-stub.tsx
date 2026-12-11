import { View, Text } from 'react-native'
export function CameraView({ style }: { style?: object }) {
  return (
    <View style={[{ backgroundColor: '#0B1622', alignItems: 'center', justifyContent: 'center' }, style]}>
      <View style={{ width: 180, height: 180, borderWidth: 3, borderColor: '#6FB1DC', borderRadius: 18 }} />
      <Text style={{ color: '#9FB6CC', marginTop: 12 }}>Camera preview (fixture)</Text>
    </View>
  )
}
export const useCameraPermissions = () => [{ granted: true }, async () => ({ granted: true })] as const
