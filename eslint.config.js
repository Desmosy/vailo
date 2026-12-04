// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'supabase/functions/*'],
  },
  {
    // This rule is for HTML. In React Native an apostrophe in text is just an apostrophe.
    rules: { 'react/no-unescaped-entities': 'off' },
  },
]);
