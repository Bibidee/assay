import { describe, expect, it } from 'vitest';
import { resolveInsets } from '../../apps/mobile/src/assay/insetmath';

describe('system bar clearance', () => {
  it('Android: a zero bottom inset is never trusted (three-button bar), a reported gesture inset is kept', () => {
    expect(resolveInsets('android', { top: 0, bottom: 0 }, 28)).toEqual({ top: 28, bottom: 48 });
    expect(resolveInsets('android', { top: 30, bottom: 16 }, 28)).toEqual({ top: 30, bottom: 16 });
    expect(resolveInsets('android', { top: 0, bottom: 0 }, 0)).toEqual({ top: 24, bottom: 48 });
  });
  it('other platforms use the reported insets unchanged', () => { expect(resolveInsets('ios', { top: 47, bottom: 34 })).toEqual({ top: 47, bottom: 34 }); });
});
