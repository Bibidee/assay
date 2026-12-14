import { describe, expect, it } from 'vitest';
import { summarizeDelivery } from '../src/watch.js';

describe('test-push delivery summary', () => {
  it('reports delivery and deactivated registrations in plain language', () => {
    const r = summarizeDelivery({ a: 'sent', b: 'revoked' });
    expect(r.summary).toEqual({ delivered: 1, deactivated: 1, failed: 0, duplicate: 0 });
    expect(r.message).toBe('Delivered to 1 device. 1 registration was no longer valid and was deactivated.');
    expect(r.message).not.toMatch(/[{}"]/);
  });
  it('no active registration is stated plainly, failures are not hidden', () => {
    expect(summarizeDelivery({}).message).toMatch(/No active device registration/);
    expect(summarizeDelivery({ a: 'failed' }).message).toMatch(/1 delivery attempt failed/);
  });
});
