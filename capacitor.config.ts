import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.postcardsfromthemidwest.game',
  appName: 'Postcards from the Midwest',
  webDir: 'dist',
  backgroundColor: '#f6ead2',
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      style: 'LIGHT',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
