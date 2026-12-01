import { readFileSync } from 'node:fs'
import type { CapacitorConfig } from '@capacitor/cli'

/** The API the Android build talks to, from frontend/.env.android (VITE_API_BASE). */
function apiBase(): string {
  try {
    const env = readFileSync('.env.android', 'utf8')
    return /^VITE_API_BASE=(.*)$/m.exec(env)?.[1]?.trim() ?? ''
  } catch {
    return ''
  }
}

// A hosted HTTPS API needs nothing special. A computer on the local network is
// plain http, which Android only allows with an http origin and cleartext enabled.
const localNetwork = apiBase().startsWith('http://')

const config: CapacitorConfig = {
  appId: 'app.courtside',
  appName: 'Courtside',
  webDir: 'dist',
  server: localNetwork ? { androidScheme: 'http', cleartext: true } : { androidScheme: 'https' },
  android: {
    backgroundColor: '#07080f',
    // Android 15+ draws apps under the status and navigation bars, and the WebView doesn't tell the
    // page how big they are: keep the page between them (the bars show the theme's dark background).
    adjustMarginsForEdgeToEdge: 'auto',
  },
}

export default config
