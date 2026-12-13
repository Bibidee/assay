import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (p: string) => any };

/** Minimal D1 look-alike over node:sqlite so the REAL Worker functions run against the REAL migrations in tests. */
export function makeDb() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../../../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  class Stmt {
    a: unknown[] = [];
    constructor(public sql: string) {}
    bind(...a: unknown[]) { this.a = a; return this; }
    run() { const r = db.prepare(this.sql).run(...this.a); return { meta: { changes: Number(r.changes) }, success: true }; }
    first() { return db.prepare(this.sql).get(...this.a) ?? null; }
    all() { return Promise.resolve({ results: db.prepare(this.sql).all(...this.a) }); }
  }
  const DB = {
    prepare: (sql: string) => new Stmt(sql),
    batch: async (stmts: Stmt[]) => { db.exec('BEGIN'); try { const out = stmts.map((s) => s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
  return { DB: DB as any, raw: db };
}
