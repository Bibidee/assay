# UI preview renders

**These are NOT screenshots of the installed Android app.** They are renders of the same React Native screens through
react-native-web in headless Chromium (390×844 @2x, dark (the app is dark by design)), using **fixture data** from `apps/mobile/preview/mock-api.ts`
(clearly illustrative: not market data, not real balances). The wallet, camera and secure storage are replaced by stubs
that exist only when `ASSAY_PREVIEW=1`; release APK builds unset that flag and are checked for preview strings.

- `screens-light.png`, `screens-dark.png`: signed-out welcome, Home, Explore, Inspect, Pay, Scan, Wallet, Merchant, Earn.
- `decision-flow-*.png`: verdict → evidence with risk acknowledgement → "what your wallet will sign".

Reproduce: `ASSAY_PREVIEW=1 API_BASE_URL=https://mock.assay.invalid npx expo export --platform web --output-dir /tmp/preview-dist`,
`node tests/ui/serve.mjs /tmp/preview-dist 8090`, then `node tests/ui/shots.mjs` / `flow-shots.mjs` / `sheet.mjs`.

What this does and does not prove: layout, typography, colour contrast and states render as designed. It does **not** prove
touch behaviour, native navigation, TalkBack, font-scale handling or wallet interaction on a device.
