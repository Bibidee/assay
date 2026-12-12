# ASSAY 0.1.1 (versionCode 2)
Fixes release-blocking defects found on a physical Tecno Spark 10C:
- **Navigation crash:** every bottom-tab press closed the app (`Cannot read property 'emit' of undefined`: the custom tab bar read a `navigation` prop that expo-router 58 does not provide). Fixed; route error boundaries and a contained-error guard added.
- **Wallet identity:** the MWA identity and the sign-in challenge now use the ASSAY-controlled HTTPS origin; Digital Asset Links are served at `/.well-known/assetlinks.json`. Phantom's acceptance is NOT yet verified on a device.
- Clear wallet-connection guidance (no wallet, declined, wrong network; devnet Testnet Mode steps).
- Wallet valuation states: devnet shows "No market value" instead of a bare "Unavailable"; empty, provider-unavailable and priced are distinct.
Checksums: `SHA256SUMS`. Known limits: not verified on any physical device after the fix; dApp Store requirements and faucet URLs unverified; swap-evaluation CPU p90/p99 above the free-plan limit (not re-measured).
