import { type ReactNode } from 'react'
import { MobileWalletProvider, createSolanaDevnet, createSolanaMainnet, type AppIdentity } from '@wallet-ui/react-native-kit'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { API_BASE, IS_JUDGE } from './config'

/** ASSAY-controlled HTTPS origin that serves /.well-known/assetlinks.json for this build's package (Mobile Wallet Adapter identity verification). */
const IDENTITY_URI = API_BASE
import { SessionProvider } from './session'

const identity: AppIdentity = IS_JUDGE
  ? { name: 'ASSAY Judge', uri: IDENTITY_URI, icon: 'icon.png' }
  : { name: 'ASSAY', uri: IDENTITY_URI, icon: 'icon.png' }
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
