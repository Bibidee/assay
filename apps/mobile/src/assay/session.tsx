import { explainWalletError } from './walletErrors'
import { IS_JUDGE } from './config'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { getBase64Decoder } from '@solana/kit'
import { api, loadTokens, post, setExpiryHandler, setTokens } from './api'

type Status = 'loading' | 'signed-out' | 'connecting' | 'signed-in'
interface Ctx {
  status: Status
  address: string | null
  error: string | null
  signIn(): Promise<void>
  signOut(): Promise<void>
}
const C = createContext<Ctx | null>(null)
export const useSession = () => {
  const v = useContext(C)
  if (!v) throw new Error('SessionProvider missing')
  return v
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const wallet = useMobileWallet()
  const [status, setStatus] = useState<Status>('loading')
  const [address, setAddress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setExpiryHandler(() => {
      setStatus('signed-out')
      setAddress(null)
    })
    loadTokens().then((t) => {
      if (t) {
        setAddress(t.address)
        setStatus('signed-in')
      } else setStatus('signed-out')
    })
  }, [])

  const signIn = useCallback(async () => {
    setError(null)
    setStatus('connecting')
    try {
      const account = wallet.account ?? (await wallet.connect())
      const addr = String(account.address)
      const ch = await post('/v1/auth/challenge', { address: addr })
      // The wallet shows this exact text. It authenticates only; it cannot move funds.
      const msgBytes = new TextEncoder().encode(ch.message)
      const signed = await wallet.signMessage(msgBytes)
      // MWA returns either the 64-byte signature or message||signature depending on wallet; accept both, reject anything else.
      const sig = signed.length === 64 ? signed : signed.length === msgBytes.length + 64 ? signed.slice(msgBytes.length) : null
      if (!sig) throw new Error('Wallet returned an unexpected signature format')
      const sigB64 = getBase64Decoder().decode(sig)
      const v = await post('/v1/auth/verify', { address: addr, nonce: ch.nonce, signature: sigB64 })
      await setTokens({ access: v.accessToken, refresh: v.refreshToken, address: addr })
      setAddress(addr)
      setStatus('signed-in')
    } catch (e: any) {
      setError(explainWalletError(e, IS_JUDGE))
      setStatus('signed-out')
    }
  }, [wallet])

  const signOut = useCallback(async () => {
    try {
      await api('POST', '/v1/auth/logout', {})
    } catch {}
    await setTokens(null)
    try {
      await wallet.disconnect()
    } catch {}
    setAddress(null)
    setStatus('signed-out')
  }, [wallet])

  const value = useMemo(() => ({ status, address, error, signIn, signOut }), [status, address, error, signIn, signOut])
  return <C.Provider value={value}>{children}</C.Provider>
}
