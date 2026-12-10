import Constants from 'expo-constants'

const extra = (Constants.expoConfig?.extra ?? {}) as { appEnv?: string; apiBaseUrl?: string }
export const APP_ENV: 'production' | 'judge' = extra.appEnv === 'judge' ? 'judge' : 'production'
export const IS_JUDGE = APP_ENV === 'judge'
export const API_BASE = (extra.apiBaseUrl ?? '').replace(/\/$/, '')
export const CLUSTER = IS_JUDGE ? 'devnet' : 'mainnet'
export const EXPLORER = (sig: string) =>
  `https://explorer.solana.com/tx/${sig}${IS_JUDGE ? '?cluster=devnet' : ''}`
export const WSOL = 'So11111111111111111111111111111111111111112'
export const USDC_MAINNET = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
