import { explainWalletError, isUserDecline, mayFallBack } from './walletErrors'
import { IS_JUDGE } from './config'
import { createContext, useCallback, useRef, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { MobileWalletProviderContext, convertSignInResult, useMobileWallet } from '@wallet-ui/react-native-kit'
import { formatSiws, signatureOf, type SiwsPayload } from './siws'
import { getAddressDecoder, getBase64Decoder, getBase64Encoder } from '@solana/kit'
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

const ellipsify = (a: string) => a.slice(0, 8) + '..' + a.slice(-8)
function getAccountFromAuthorized(a: { address: string; icon?: string; label?: string }) {
  const address = getAddressDecoder().decode(getBase64Encoder().encode(a.address))
  return { address, addressBase64: a.address, icon: a.icon, label: a.label ?? ellipsify(String(address)) }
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

  const mw = useContext(MobileWalletProviderContext)

  /**
   * ONE wallet session: authorize (with the Sign-In-With-Solana payload, never reusing an old auth token so the wallet must answer afresh) and, only if the
   * wallet did not return a usable sign-in result, sign ASSAY's exact SIWS text through the SAME open session. No second connection, no second wallet chooser.
   * The server verifies the Ed25519 signature, domain, nonce (single use) and network; nothing is trusted from the client.
   */
  const singleSessionSignIn = useCallback(async () => {
    const ch = await post('/v1/auth/siws-challenge', {})
    const payload = ch.payload as SiwsPayload
    const dec = getBase64Decoder()
    let out: { v: any; addr: string } | undefined
    await wallet.connectAnd(async (w0) => {
      const w = w0 as any // the open session also carries signMessages (the typed surface here is authorize-only)
      const res = (await w.authorize({ chain: mw.chain, identity: mw.identity, sign_in_payload: payload } as any)) as any
      const first = res.accounts[0] as { address: string; icon?: string; label?: string } | undefined
      if (!first) throw new Error('The wallet did not authorize an account')
      const account = getAccountFromAuthorized(first) as any
      await mw.store.persist({ accounts: res.accounts.map((a: any) => getAccountFromAuthorized(a)), authToken: res.auth_token, selectedAccount: account } as any)
      const addr = String(account.address)
      const verify = (signedMessage: Uint8Array, signature: Uint8Array) =>
        post('/v1/auth/siws-verify', { address: addr, nonce: payload.nonce, signedMessage: dec.decode(signedMessage), signature: dec.decode(signature) })
      if (res.sign_in_result) {
        try {
          const r = convertSignInResult({ account, signInResult: res.sign_in_result } as any)
          out = { v: await verify(r.signedMessage, r.signature), addr }
          return
        } catch (e: any) {
          // The wallet's own sign-in text was not in the layout ASSAY issued: sign ASSAY's text in this same session. Declines/network errors are not retried.
          if (!mayFallBack(e)) throw e
        }
      }
      const msg = new TextEncoder().encode(formatSiws(payload, addr))
      const signed = await w.signMessages({ addresses: [first.address], payloads: [msg] })
      const sig = signatureOf(signed[0] as Uint8Array, msg)
      if (!sig) throw new Error('Wallet returned an unexpected signature format')
      out = { v: await verify(msg, sig), addr }
    })
    if (!out) throw new Error('Sign-in did not complete')
    return out
  }, [wallet, mw])

  const inFlight = useRef(false)
  const signIn = useCallback(async () => {
    // Single flight: a second tap, re-render, foregrounding or screen mount can never start a parallel wallet authorization.
    if (inFlight.current) return
    inFlight.current = true
    setError(null)
    setStatus('connecting')
    try {
      const r = await singleSessionSignIn()
      await setTokens({ access: r.v.accessToken, refresh: r.v.refreshToken, address: r.addr })
      setAddress(r.addr)
      setStatus('signed-in')
    } catch (e: any) {
      setError(explainWalletError(e, IS_JUDGE))
      setStatus('signed-out')
    } finally {
      inFlight.current = false
    }
  }, [singleSessionSignIn])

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
