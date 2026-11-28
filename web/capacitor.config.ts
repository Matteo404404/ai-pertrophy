import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.matteo404404.aipertrophy',
  appName: 'ai-pertrophy',
  webDir: 'dist',
  // Plugin results carry health data; never write them to logcat, debug builds included.
  loggingBehavior: 'none',
  android: {
    // Everything is bundled in the APK; the WebView never loads remote code.
    allowMixedContent: false,
  },
  plugins: {
    // Edge-to-edge: Capacitor passes the system bar sizes to CSS as --safe-area-inset-*.
    SystemBars: { insetsHandling: 'css' },
  },
};

export default config;
