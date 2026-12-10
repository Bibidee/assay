import { useColorScheme } from 'react-native'

export const palette = {
  ink: '#142539',
  glacier: '#F4F7FA',
  mineral: '#275B83',
  amber: '#B47824',
  ok: '#2E7D5B',
  bad: '#B3372F',
}

export function useColors() {
  const dark = useColorScheme() === 'dark'
  return {
    dark,
    bg: dark ? '#0C1722' : palette.glacier,
    card: dark ? '#142539' : '#FFFFFF',
    border: dark ? '#26405A' : '#D8E1E9',
    text: dark ? '#F4F7FA' : palette.ink,
    muted: dark ? '#9FB3C6' : '#58708A',
    accent: dark ? '#6FA8D0' : palette.mineral,
    warn: dark ? '#E0A857' : palette.amber,
    ok: dark ? '#5CC49A' : palette.ok,
    bad: dark ? '#F08078' : palette.bad,
  }
}
export type Colors = ReturnType<typeof useColors>
