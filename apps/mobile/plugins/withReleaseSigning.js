// Patches the generated Gradle project so release builds are signed with a keystore supplied via environment
// variables (never committed). Fails the build if they are missing, so an unsigned/debug-signed release cannot ship.
const { withAppBuildGradle } = require('expo/config-plugins')

module.exports = (config) =>
  withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents
    if (!g.includes('ASSAY_KEYSTORE')) {
      g = g.replace(
        /signingConfigs \{/,
        `signingConfigs {
        release {
            def ks = System.getenv('ASSAY_KEYSTORE')
            if (ks) {
                storeFile file(ks)
                storePassword System.getenv('ASSAY_STORE_PASSWORD')
                keyAlias System.getenv('ASSAY_KEY_ALIAS')
                keyPassword System.getenv('ASSAY_STORE_PASSWORD')
            }
        }`,
      )
      g = g.replace(/(release \{\s*\n\s*\/\/ Caution[^\n]*\n\s*\/\/ see[^\n]*\n\s*)signingConfig signingConfigs\.debug/, `$1if (!System.getenv('ASSAY_KEYSTORE')) { throw new GradleException('ASSAY_KEYSTORE is required for release builds') }\n            signingConfig signingConfigs.release`)
    }
    cfg.modResults.contents = g
    return cfg
  })
