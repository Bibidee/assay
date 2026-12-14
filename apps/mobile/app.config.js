// ASSAY app config. APP_ENV selects the production (mainnet) or judge (devnet) build identity.
const APP_ENV = process.env.APP_ENV || 'production';
if (!['production', 'judge'].includes(APP_ENV)) throw new Error(`Unsupported APP_ENV: ${APP_ENV}`);
const judge = APP_ENV === 'judge';

module.exports = {
  expo: {
    name: judge ? 'ASSAY Judge (devnet)' : 'ASSAY',
    slug: 'assay-seeker',
    scheme: judge ? 'assay-judge' : 'assay',
    version: '0.1.6',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    icon: './assets/images/icon.png',
    android: {
      // Firebase client config is supplied at build time (never committed): GOOGLE_SERVICES_JSON=/path/google-services.json
      ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
      package: judge ? 'app.assay.seeker.judge' : 'app.assay.seeker',
      versionCode: 7,
      softwareKeyboardLayoutMode: 'resize',
      adaptiveIcon: {
        backgroundColor: '#142539',
        backgroundImage: './assets/images/android-icon-background.png',
        foregroundImage: './assets/images/android-icon-foreground.png',
        monochromeImage: './assets/images/android-icon-monochrome.png',
      },
      blockedPermissions: [
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.RECORD_AUDIO',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.USE_BIOMETRIC',
        'android.permission.USE_FINGERPRINT',
      ],
      predictiveBackGestureEnabled: false,
      allowBackup: false,
    },
    web: { bundler: 'metro', output: 'single', favicon: './assets/images/favicon.png' },
    experiments: { reactCompiler: true, typedRoutes: true },
    plugins: [
      ['expo-dev-client', { showMenuAtLaunch: false, skipOnboarding: true }],
      'expo-router',
      ['expo-splash-screen', { android: { image: './assets/images/splash-icon.png', imageWidth: 76 }, backgroundColor: '#142539' }],
      'expo-status-bar',
      'expo-font',
      './plugins/withReleaseSigning',
      ['expo-camera', { cameraPermission: 'ASSAY uses the camera only to scan payment QR codes.', recordAudioAndroidPermission: false }],
      'expo-secure-store',
      ['expo-share-intent', { disableIOS: true, androidIntentFilters: ['text/*'] }],
      ['react-native-nfc-manager', { nfcPermission: 'ASSAY reads and writes payment-request tags only when you tap the NFC button.', includeNdefEntitlement: false }],
      './plugins/withAssayWidget',
      ['expo-notifications', { color: '#5B3DF5' }],
    ],
    extra: {
      appEnv: APP_ENV,
      apiBaseUrl: process.env.API_BASE_URL || (judge ? 'https://assay-judge.example.invalid' : 'https://assay-api.example.invalid'),
    },
  },
};
