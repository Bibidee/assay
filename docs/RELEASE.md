# Release process

1. `npm run typecheck && npm test && npm run secret-scan`; mobile `tsc` + `eslint`.
2. Surfpool e2e (`tests/fork/e2e-api.ts`, `e2e-extra.ts`) on a private fork.
3. `wrangler d1 migrations apply` then `wrangler deploy` for `--env judge` and `--env production`; check `/v1/health`.
4. Build locally with signing material outside the repo: `APP_ENV=<judge|production> API_BASE_URL=<worker> npx expo prebuild -p android`, then `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a` (JDK 17). The build never sets `ASSAY_PREVIEW`.
5. `apksigner verify --print-certs`, `aapt dump badging` (package, permissions), unpack and run the secret scan, grep for preview strings and placeholder hosts.
6. Record SHA-256 and the exact source commit in `evidence/release/`.
7. Publish through GitHub Releases (owner action if the automation is not permitted to create releases).
