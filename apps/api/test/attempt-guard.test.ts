import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (p: string) => any };
type DB = any;
import { readFileSync } from 'node:fs';
import { explorerUrl } from '../src/requests.js';

const db = () => { const d = new DatabaseSync(':memory:'); for (const f of ['0001_init.sql', '0002_attempt_guard.sql']) d.exec(readFileSync(new URL(`../../../migrations/${f}`, import.meta.url), 'utf8')); return d; };
const ins = (d: DB, id: string, rev: number, sig: string, state: string) => d.prepare('INSERT OR IGNORE INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at) VALUES (?,?,?,?,?,?,1,1)').run(id, 'intent1', rev, 'mainnet', sig, state).changes;

describe('regression: one live attempt per intent across revisions', () => {
  it('a second revision cannot start while another revision is live', () => {
    const d = db();
    expect(ins(d, 'a1', 2, 'sigA', 'submitted')).toBe(1);
    expect(ins(d, 'a2', 3, 'sigB', 'submitting')).toBe(0);
    expect(ins(d, 'a3', 4, 'sigC', 'reported')).toBe(0);
  });
  it('unknown outcomes keep blocking until explicitly expired or failed', () => {
    const d = db();
    ins(d, 'a1', 2, 'sigA', 'unknown');
    expect(ins(d, 'a2', 3, 'sigB', 'submitting')).toBe(0);
    d.prepare("UPDATE attempts SET state='expired' WHERE id='a1'").run();
    expect(ins(d, 'a2', 3, 'sigB', 'submitting')).toBe(1);
  });
  it('a failed attempt allows a fresh one; another intent is unaffected', () => {
    const d = db();
    ins(d, 'a1', 2, 'sigA', 'failed');
    expect(ins(d, 'a2', 3, 'sigB', 'submitted')).toBe(1);
    expect(d.prepare('INSERT OR IGNORE INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at) VALUES (?,?,?,?,?,?,1,1)').run('b1', 'other', 1, 'mainnet', 'sigZ', 'submitted').changes).toBe(1);
  });
});

describe('regression: explorer links per network', () => {
  it('mainnet/devnet link correctly; a fork never gets a public explorer link', () => {
    expect(explorerUrl('mainnet', 'S')).toBe('https://explorer.solana.com/tx/S');
    expect(explorerUrl('devnet', 'S')).toBe('https://explorer.solana.com/tx/S?cluster=devnet');
    expect(explorerUrl('fork', 'S')).toBeNull();
  });
});
