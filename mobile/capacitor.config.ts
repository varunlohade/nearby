import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Change before the first App Store build: this must match the bundle ID
  // registered in the Apple Developer account.
  appId: 'world.nearby.app',
  appName: 'nearby',
  webDir: 'dist',
  backgroundColor: '#030508',
  ios: {
    // The montage runs edge to edge, under the status bar and home indicator.
    contentInset: 'never',
  },
  plugins: {
    SocialLogin: {
      providers: { google: true, apple: true, facebook: false, twitter: false },
    },
  },
};

export default config;
