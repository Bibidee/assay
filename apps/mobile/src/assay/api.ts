import * as SecureStore from 'expo-secure-store'
import { API_BASE } from './config'

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public detail?: any) {
    super(message)
  }
}

let access: string | null = null
let refresh: string | null = null
let onExpired: (() => void) | null = null
const KEY = 'assay.session.v1'

export async function loadTokens() {
  try {
    const raw = await SecureStore.getItemAsync(KEY)
    if (raw) {
      const t = JSON.parse(raw)
      access = t.access
      refresh = t.refresh
      return t as { access: string; refresh: string; address: string }
    }
  } catch {}
  return null
}
export async function setTokens(t: { access: string; refresh: string; address: string } | null) {
  access = t?.access ?? null
  refresh = t?.refresh ?? null
  if (t) await SecureStore.setItemAsync(KEY, JSON.stringify(t))
  else await SecureStore.deleteItemAsync(KEY)
}
export function setExpiryHandler(fn: () => void) {
  onExpired = fn
}

async function raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(API_BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(access ? { authorization: `Bearer ${access}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let data: any = null
  try {
    data = await res.json()
  } catch {}
  return { res, data }
}

export async function api<T = any>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  let r = await raw(method, path, body, headers)
  if (r.res.status === 401 && refresh && !path.startsWith('/v1/auth/')) {
    const rr = await raw('POST', '/v1/auth/refresh', { refreshToken: refresh })
    if (rr.res.ok && rr.data?.accessToken) {
      const address = (await loadTokens())?.address ?? ''
      await setTokens({ access: rr.data.accessToken, refresh: rr.data.refreshToken ?? refresh, address })
      r = await raw(method, path, body, headers)
    } else {
      await setTokens(null)
      onExpired?.()
    }
  }
  if (!r.res.ok) {
    const e = r.data?.error
    throw new ApiError(r.res.status, e?.code ?? 'HTTP_' + r.res.status, e?.message ?? `Request failed (${r.res.status})`, e?.detail)
  }
  return r.data as T
}
export const get = <T = any>(p: string) => api<T>('GET', p)
export const post = <T = any>(p: string, b?: unknown, h?: Record<string, string>) => api<T>('POST', p, b ?? {}, h)
