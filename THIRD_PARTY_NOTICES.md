# Third-party notices

ASSAY is MIT licensed. It builds on the following, each under its own license (see the package's own LICENSE):

- Solana Mobile `templates/mobile/expo-kit-wallet` (Apache-2.0 / MIT per upstream), commit 44efac78c3391a896c84e4521917995bc7f057cf. See docs/PROVENANCE.md.
- Expo, React Native, expo-router, expo-camera, expo-secure-store, expo-clipboard (MIT)
- `@wallet-ui/react-native-kit`, Solana Mobile Wallet Adapter (Apache-2.0)
- `@solana/kit`, `@solana/web3.js`, `bs58` (MIT)
- `qrcode-generator` (MIT)
- Cloudflare Workers / wrangler / D1 (Apache-2.0 / MIT tooling)
- Surfpool (test tooling only, not shipped)

Market data: CoinGecko (attribution displayed in-app). Routing and lending instructions: Jupiter. Chain access: Helius.
Run `npx license-checker --production` in each workspace for the full transitive list.
