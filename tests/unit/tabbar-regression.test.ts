import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const layout = readFileSync('apps/mobile/src/app/(tabs)/_layout.tsx', 'utf8').replace(/\/\/.*$/gm, '');
const view = 'apps/mobile/node_modules/expo-router/build/react-navigation/bottom-tabs/views/BottomTabView.js';

describe('tab bar crash regression (Tecno Spark 10C: "Cannot read property \'emit\' of undefined")', () => {
  it('the custom tab bar never reads a `navigation` prop', () => {
    expect(layout).not.toMatch(/navigation\.(emit|navigate)/);
    expect(layout).toMatch(/emitter/);
    expect(layout).toMatch(/navigateToTab/);
  });
  it.skipIf(!existsSync(view))('the installed expo-router really passes {emitter, navigateToTab} and no `navigation` to a custom tabBar', () => {
    const src = readFileSync(view, 'utf8');
    const call = src.slice(src.indexOf('tabBar({'), src.indexOf('tabBar({') + 400);
    expect(call).toMatch(/emitter/);
    expect(call).toMatch(/navigateToTab/);
    expect(call).not.toMatch(/\bnavigation\b/);
  });
  it('press handling cannot throw out of the handler', () => {
    expect(layout).toMatch(/try \{[\s\S]*navigateToTab[\s\S]*\} catch/);
  });
});
