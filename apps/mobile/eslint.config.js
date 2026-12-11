// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'preview/*'],
  },
  {
    // React Compiler advisories (patterns are intentional: effect-driven loading, Animated refs). Reported as warnings, not errors.
    rules: { 'react-hooks/set-state-in-effect': 'warn', 'react-hooks/refs': 'warn', 'react/no-unescaped-entities': 'off' },
  },
])
