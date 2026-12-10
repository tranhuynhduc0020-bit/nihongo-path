import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.nihongopath.srs',
  appName: 'Nihongo Path',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
