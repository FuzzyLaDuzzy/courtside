import type { FullConfig } from '@playwright/test'

/**
 * Warm the backend before any test runs: the first request for the season schedule, the
 * league-wide stats or a game summary parses large fixtures, and several tests asking at once
 * on a cold server made first-load checks slow. Failures are ignored: the tests report real ones.
 */
export default async function warmUp(config: FullConfig): Promise<void> {
  const health = config.webServer?.url // the first web server is the API (see webServers())
  if (!health?.endsWith('/api/health')) return
  const api = health.slice(0, -'/health'.length)
  const paths = [
    '/sim/season',
    '/sim/matchup?away=14&home=18',
    '/standings',
    '/teams',
    '/games/401909326',
    '/players/3934672/seasons',
    '/teams/18/seasons/2026',
  ]
  await Promise.all(paths.map((path) => fetch(`${api}${path}`).catch(() => undefined)))
}
