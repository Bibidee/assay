import { type ReactNode } from 'react'
import { MobileWalletProvider, createSolanaDevnet, createSolanaMainnet, type AppIdentity } from '@wallet-ui/react-native-kit'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { IS_JUDGE } from './config'
import { SessionProvider } from './session'

const identity: AppIdentity = IS_JUDGE
  ? { name: 'ASSAY Judge', uri: 'https://github.com/Bibidee/assay', icon: 'favicon.ico' }
  : { name: 'ASSAY', uri: 'https://github.com/Bibidee/assay', icon: 'favicon.ico' }
const cluster = IS_JUDGE ? createSolanaDevnet() : createSolanaMainnet('https://api.mainnet-beta.solana.com')

export function Providers({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <MobileWalletProvider cluster={cluster} identity={identity}>
        <SessionProvider>{children}</SessionProvider>
      </MobileWalletProvider>
    </GestureHandlerRootView>
  )
}
