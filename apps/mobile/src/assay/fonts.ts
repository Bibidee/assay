import { useFonts } from 'expo-font'
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans'
import { Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora'

export function useAssayFonts() {
  return useFonts({
    PJS_400: PlusJakartaSans_400Regular, PJS_500: PlusJakartaSans_500Medium, PJS_600: PlusJakartaSans_600SemiBold, PJS_700: PlusJakartaSans_700Bold, PJS_800: PlusJakartaSans_800ExtraBold,
    Sora_600: Sora_600SemiBold, Sora_700: Sora_700Bold, Sora_800: Sora_800ExtraBold,
  })
}
