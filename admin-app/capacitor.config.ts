import type { CapacitorConfig } from '@capacitor/cli';

/** Must match ADMIN_UI_SLUG (server) and VITE_ADMIN_UI_SLUG (npm run build). */
const ADMIN_UI_SLUG = 'gs-secure-desk-7f3a';

const config: CapacitorConfig = {
  appId: 'io.gamestrike.admin',
  appName: 'GameStrike Admin',
  webDir: '../dist',
  server: {
    /** Path URL — Android WebView often drops the # fragment on cold start. */
    url: `https://gamestrike.io/${ADMIN_UI_SLUG}`,
    androidScheme: 'https',
    cleartext: true,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      style: 'DARK',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
