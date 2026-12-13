import { explainWalletError, isUserDecline, mayFallBack } from './walletErrors'
import { IS_JUDGE } from './config'
import { createContext, useCallback, useRef, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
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

  /** One wallet interaction: authorize + Sign In With Solana. Server verifies the wallet's signature over the exact signed text, our domain, nonce and network. */
  const combinedSignIn = useCallback(async () => {
    const ch = await post('/v1/auth/siws-challenge', {})
    const out = await wallet.signIn(ch.payload)
    const addr = String(out.account.address)
    const dec = getBase64Decoder()
    return post('/v1/auth/siws-verify', { address: addr, nonce: ch.payload.nonce, signedMessage: dec.decode(out.signedMessage), signature: dec.decode(out.signature) }).then((v: any) => ({ v, addr }))
  }, [wallet])

  /** Fallback for wallets without sign-in support: authorize, then sign the server's address-bound challenge message. */
  const legacySignIn = useCallback(async () => {
    const account = wallet.account ?? (await wallet.connect())
    const addr = String(account.address)
    const ch = await post('/v1/auth/challenge', { address: addr })
    const msgBytes = new TextEncoder().encode(ch.message)
    const signed = await wallet.signMessage(msgBytes)
    // MWA returns either the 64-byte signature or message||signature depending on wallet; accept both, reject anything else.
    const sig = signed.length === 64 ? signed : signed.length === msgBytes.length + 64 ? signed.slice(msgBytes.length) : null
    if (!sig) throw new Error('Wallet returned an unexpected signature format')
    const v = await post('/v1/auth/verify', { address: addr, nonce: ch.nonce, signature: getBase64Decoder().decode(sig) })
    return { v, addr }
  }, [wallet])

  const inFlight = useRef(false)
  const signIn = useCallback(async () => {
    // Single flight: a second tap, re-render or screen mount can never start a parallel wallet authorization.
    if (inFlight.current) return
    inFlight.current = true
    setError(null)
    setStatus('connecting')
    try {
      let r: { v: any; addr: string }
      try { r = await combinedSignIn() } catch (e: any) {
        // The compatibility path (a second wallet round-trip) is only for "this wallet cannot do sign-in" or "this wallet formats the SIWS text differently".
        // A decline, a wallet timeout, a network/server failure or a bad signature is reported once and never restarts authentication.
        if (!mayFallBack(e)) throw e
        r = await legacySignIn()
      }
      await setTokens({ access: r.v.accessToken, refresh: r.v.refreshToken, address: r.addr })
      setAddress(r.addr)
      setStatus('signed-in')
    } catch (e: any) {
      setError(explainWalletError(e, IS_JUDGE))
      setStatus('signed-out')
    } finally {
      inFlight.current = false
    }
  }, [combinedSignIn, legacySignIn])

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
