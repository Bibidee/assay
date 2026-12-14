import { describe, expect, it } from 'vitest';
import { sitePage } from '../src/site.js';
describe('public information pages', () => {
  it('serve home, privacy, terms and support without any email address or script', async () => {
    for (const p of ['/', '/privacy', '/terms', '/support']) {
      const r = sitePage(p)!; expect(r.status).toBe(200); const t = await r.text();
      expect(t).not.toMatch(/<script/i); expect(t).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    }
    expect(await sitePage('/privacy')!.text()).toMatch(/does not do/); expect(sitePage('/nope')).toBeNull();
    expect(await sitePage('/')!.text()).toMatch(/releases/);
  });
});
