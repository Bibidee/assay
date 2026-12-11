import { useFonts } from 'expo-font'
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope'
import { Fraunces_600SemiBold, Fraunces_700Bold, Fraunces_800ExtraBold } from '@expo-google-fonts/fraunces'

export function useAssayFonts() {
  return useFonts({
    PJS_400: Manrope_400Regular, PJS_500: Manrope_500Medium, PJS_600: Manrope_600SemiBold, PJS_700: Manrope_700Bold, PJS_800: Manrope_800ExtraBold,
    Sora_600: Fraunces_600SemiBold, Sora_700: Fraunces_700Bold, Sora_800: Fraunces_800ExtraBold,
  })
}
