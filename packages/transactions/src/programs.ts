export const PROGRAMS = {
  system: '11111111111111111111111111111111',
  token: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  token2022: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  ata: 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  computeBudget: 'ComputeBudget111111111111111111111111111111',
  memo: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  jupiterV6: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
  jupiterLend: 'jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9',
} as const;

/** Top-level programs that may appear in a user-signed ASSAY transaction. Venue programs are reached only via CPI from the router. */
export const DEFAULT_ALLOWED_PROGRAMS: string[] = [PROGRAMS.system, PROGRAMS.token, PROGRAMS.token2022, PROGRAMS.ata, PROGRAMS.computeBudget, PROGRAMS.memo, PROGRAMS.jupiterV6];
export const EARN_ALLOWED_PROGRAMS: string[] = [...DEFAULT_ALLOWED_PROGRAMS, PROGRAMS.jupiterLend];
