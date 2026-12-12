import { describe, expect, it } from 'vitest';
import { assetLinks } from '../src/identity.js';

describe('Digital Asset Links', () => {
  it('lists both packages with colon-separated uppercase release certificate fingerprints', () => {
    const l = assetLinks();
    const by = Object.fromEntries(l.map((x) => [x.target.package_name, x.target.sha256_cert_fingerprints[0]]));
    for (const x of l) { expect(x.relation).toEqual(['delegate_permission/common.handle_all_urls']); expect(x.target.namespace).toBe('android_app'); expect(x.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/); }
    expect(by['app.assay.seeker']!.replace(/:/g, '').toLowerCase()).toBe('577092730e3d3272f4adcc47f2bb1a978def10807231e79b9811a2ab631c5300');
    expect(by['app.assay.seeker.judge']!.replace(/:/g, '').toLowerCase()).toBe('49ad46a377af26d35f269ecf564555e4ed0e3ad0b6f1bab47f418d4c0123b0a7');
  });
});

import { valuationOf } from '../src/market.js';
describe('wallet valuation states', () => {
  it('never presents unknown as zero and distinguishes empty, devnet and provider failure', () => {
    expect(valuationOf('devnet', false, true).state).toBe('no-market-devnet');
    expect(valuationOf('mainnet', false, false).state).toBe('provider-unavailable');
    expect(valuationOf('mainnet', true, true).state).toBe('empty');
    expect(valuationOf('mainnet', true, false).state).toBe('priced');
  });
});
