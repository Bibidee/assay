// PREVIEW ONLY (ASSAY_PREVIEW=1 web render). Replaces the native wallet so screens can be rendered in a browser. Never bundled in APKs.
import './mock-api'
import { createContext, useContext, type ReactNode } from 'react'
const ACCOUNT = { address: '7xKXq2m9Pd4WvB8nR3cYfT6uLhA1sZ5eJgQoNiDk3vMp', label: 'Preview wallet' }
const Ctx = createContext<any>(null)
// Context the real kit exports (used by single-session sign-in); the stub gives it a value so the preview renders.
export const MobileWalletProviderContext = createContext<any>({ chain: 'solana:devnet', identity: {}, store: {}, cache: {} })
export const convertSignInResult = (r: unknown) => r
export const createSolanaDevnet = () => ({})
export const createSolanaMainnet = () => ({})
export function MobileWalletProvider({ children }: { children: ReactNode; cluster?: unknown; identity?: unknown }) {
  const value = {
    account: ACCOUNT,
    connect: async () => ACCOUNT,
    disconnect: async () => {},
    signMessage: async () => new Uint8Array(64),
    signTransaction: async (t: unknown) => t,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export const useMobileWallet = () => useContext(Ctx)
export type AppIdentity = unknown
