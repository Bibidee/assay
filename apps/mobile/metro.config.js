const { getDefaultConfig } = require('expo/metro-config')
const { withUniwindConfig } = require('uniwind/metro')
const path = require('path')
const fs = require('fs')

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// ASSAY shares the pure-TypeScript decision engine with the Worker (identical hashes/decisions on device).
const decisionSrc = path.resolve(__dirname, '../../packages/decision/src')
config.watchFolders = [...(config.watchFolders ?? []), decisionSrc]
config.resolver.extraNodeModules = { ...(config.resolver.extraNodeModules ?? {}), '@assay/decision': decisionSrc }

// The shared sources use NodeNext-style "./x.js" specifiers that point at "./x.ts".
// ASSAY_PREVIEW=1 renders the screens in a browser with stubbed wallet/camera/storage. Never used for APK builds.
const preview = process.env.ASSAY_PREVIEW === '1'
const previewAlias = preview ? {
  '@wallet-ui/react-native-kit': path.resolve(__dirname, 'preview/wallet-stub.tsx'),
  'expo-secure-store': path.resolve(__dirname, 'preview/secure-store-stub.ts'),
  'expo-camera': path.resolve(__dirname, 'preview/camera-stub.tsx'),
  'react-native-quick-crypto': path.resolve(__dirname, 'preview/noop.ts'),
  'react-native-nfc-manager': path.resolve(__dirname, 'preview/nfc-stub.ts'),
  'expo-notifications': path.resolve(__dirname, 'preview/notifications-stub.ts'),
  'expo-share-intent': path.resolve(__dirname, 'preview/share-intent-stub.tsx'),
} : {}
const upstream = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.startsWith('.') && moduleName.endsWith('.js') && context.originModulePath.startsWith(decisionSrc)) {
    const ts = path.resolve(path.dirname(context.originModulePath), moduleName.replace(/\.js$/, '.ts'))
    if (fs.existsSync(ts)) return { type: 'sourceFile', filePath: ts }
  }
  if (previewAlias[moduleName]) return { type: 'sourceFile', filePath: previewAlias[moduleName] }
  if (moduleName === '@assay/decision') return { type: 'sourceFile', filePath: path.join(decisionSrc, 'index.ts') }
  return (upstream ?? context.resolveRequest)(context, moduleName, platform)
}

const uniwindConfig = withUniwindConfig(config, {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
})

uniwindConfig.cacheStores = ({ FileStore }) => [
  new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') }),
]

module.exports = uniwindConfig
