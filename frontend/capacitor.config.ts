import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.courtside',
  appName: 'Courtside',
  webDir: 'dist',
  server: {
    // Plain http origin so the app may call the Courtside API on the local network.
    androidScheme: 'http',
    cleartext: true,
  },
  android: { backgroundColor: '#07090e' },
}

export default config
