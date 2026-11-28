import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.matteo404404.aipertrophy',
  appName: 'ai-pertrophy',
  webDir: 'dist',
  android: {
    // Everything is bundled in the APK; the WebView never loads remote code.
    allowMixedContent: false,
  },
};

export default config;
