import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (p: string) => any };
import { describe, expect, it } from 'vitest';

const dir = new URL('../../../migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

describe('D1 migrations preserve existing records', () => {
  it('upgrading a database populated at 0005 to the latest keeps every row and adds the guards', () => {
    const d = new DatabaseSync(':memory:');
    for (const f of files.filter((x) => x <= '0005_verdict.sql')) d.exec(readFileSync(new URL(f, dir), 'utf8'));
    d.exec("INSERT INTO users (address,network,created_at) VALUES ('A','mainnet',1)");
    d.exec("INSERT INTO payment_requests (id,public_id,network,merchant,recipient,mint,decimals,units,reference,status,created_at,expires_at) VALUES ('r1','p1','mainnet','M','R','SOL',9,'1','REF','paid',1,2)");
    const before = { u: (d.prepare('SELECT count(*) c FROM users').get() as any).c, r: (d.prepare('SELECT count(*) c FROM payment_requests').get() as any).c };
    for (const f of files.filter((x) => x > '0005_verdict.sql')) d.exec(readFileSync(new URL(f, dir), 'utf8'));
    expect({ u: (d.prepare('SELECT count(*) c FROM users').get() as any).c, r: (d.prepare('SELECT count(*) c FROM payment_requests').get() as any).c }).toEqual(before);
    const idx = (d.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as any[]).map((x) => x.name);
    expect(idx).toContain('one_unresolved_earn'); expect(idx).toContain('one_live_reference');
    expect((d.prepare("SELECT name FROM sqlite_master WHERE name='public_receipts'").get() as any)?.name).toBe('public_receipts');
  });
  it('the unique indexes really refuse a second live attempt', () => {
    const d = new DatabaseSync(':memory:'); for (const f of files) d.exec(readFileSync(new URL(f, dir), 'utf8'));
    const ins = (id: string, state: string) => d.prepare("INSERT INTO attempts (id,intent_id,revision,network,signature,state,created_at,updated_at,reference,address,scope) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(id, 'i' + id, 1, 'mainnet', 'S' + id, state, 1, 1, 'REF', 'W', 'earn');
    ins('1', 'submitted'); expect(() => ins('2', 'submitted')).toThrow(); ins('3', 'failed');
  });
});
