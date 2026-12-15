/**
 * Whole seasons from ESPN, for the playoff odds and the accuracy replay: downloaded a month at a
 * time (each a few hundred KB) and read in a web worker, so the page stays smooth.
 *
 * The page keeps each month it downloads (a worker can't reach saved copies): a finished month is
 * never downloaded again, a month still to come is reused for a day, and this month is always
 * downloaded, as its games are being played.
 */
import { ApiError, type ApiErrorKind } from '@/api/client'
import type { Backtest, SeasonGame, Standings } from '@/api/types'
import { leagueToday } from '@/lib/dates'
import { readSaved, writeSaved } from '@/lib/savedData'
import { buildBacktest } from './backtest'
import { espnJSON } from './client'
import { REMAINING_STATES } from './season'
import { mapSeasonGames } from './sim'
import { ESPN_SITE } from './urls'

export const DAY_MS = 86_400_000
const MONTH_KIND = 'season-month'
const MONTHS_KEPT = 12

/** Whether a saved month (`YYYYMM`) can be used as it is, given this league month. */
export function reusableMonth(games: SeasonGame[], savedAt: number, month: string, thisMonth: string, now: number): boolean {
  if (!games.length) return false // something went wrong: ask again
  if (month < thisMonth) return games.every((g) => !REMAINING_STATES.has(g.state)) // a postponed game may still be played
  if (month > thisMonth) return now - savedAt < DAY_MS // dates and times can still move
  return false
}

/** Each item through `run`, two at a time (each raw month is a few MB in memory), in order. */
async function inTwos<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  let next = 0
  let failed = false
  const lane = async () => {
    while (next < items.length && !failed) {
      const i = next++
      try {
        results[i] = await run(items[i]!)
      } catch (error) {
        failed = true // stop starting downloads nobody will use
        throw error
      }
    }
  }
  await Promise.all([lane(), lane()])
  return results
}

const month = (value: string, fresh: boolean) => espnJSON(`${ESPN_SITE}/scoreboard`, { dates: value, limit: 1000 }, { fresh })

/** Each month's regular-season games. */
export async function downloadMonths(months: string[], fresh: boolean): Promise<Map<string, SeasonGame[]>> {
  const games = await inTwos(months, async (value) => mapSeasonGames(await month(value, fresh)))
  return new Map(months.map((value, i) => [value, games[i]!]))
}

/** What the accuracy replay needs besides the games. Maps survive postMessage. */
export interface BacktestJob {
  season: number
  standings: Standings
  lastSeason: Map<string, number>
  divisions: Map<string, string>
  now: number
}

/** A finished season (the year it ends) replayed through the model, as service.backtest does. */
export async function replaySeason(job: BacktestJob): Promise<Backtest> {
  const { season } = job
  const months = [...[10, 11, 12].map((m) => `${season - 1}${m}`), ...[1, 2, 3, 4, 5, 6].map((m) => `${season}0${m}`)]
  const parts = await inTwos(months, async (value) => {
    const raw = await month(value, false)
    return [mapSeasonGames(raw, [2], season), mapSeasonGames(raw, [3], season)] as const
  })
  const regular = new Map<string, SeasonGame>()
  const playoffs = new Map<string, SeasonGame>()
  for (const [games, postseason] of parts) {
    for (const g of games) regular.set(g.id, g)
    for (const g of postseason) playoffs.set(g.id, g)
  }
  if (!regular.size) throw new ApiError('not_found', `No games for the ${season} season`)
  // The result is kept for the whole season, so never build it from part of one (October to April).
  const missing = parts.slice(0, 7).findIndex(([games]) => !games.length)
  if (missing >= 0) throw new ApiError('server', `ESPN returned no games for ${months[missing]}`)
  return buildBacktest(season, [...regular.values()], [...playoffs.values()], job.standings, job.lastSeason, job.divisions, new Date(job.now))
}

// --------------------------------------------------------------------------- runner

export type SeasonsJob = { id: number } & ({ kind: 'months'; months: string[]; fresh: boolean } | { kind: 'backtest'; job: BacktestJob })
export type SeasonsReply = { id: number } & ({ value: unknown } | { error: { kind: ApiErrorKind; message: string; status?: number } })

/** Run a job and describe how it went, as the worker posts it back. */
export async function answer(job: SeasonsJob): Promise<SeasonsReply> {
  try {
    const value = job.kind === 'months' ? await downloadMonths(job.months, job.fresh) : await replaySeason(job.job)
    return { id: job.id, value }
  } catch (error) {
    const known = error instanceof ApiError ? error : null
    const message = error instanceof Error ? error.message : String(error)
    return { id: job.id, error: { kind: known?.kind ?? 'server', message, status: known?.status } }
  }
}

export interface SeasonsRunner {
  months(months: string[], fresh: boolean): Promise<Map<string, SeasonGame[]>>
  backtest(job: BacktestJob): Promise<Backtest>
}

interface Waiting {
  job: SeasonsJob
  resolve: (value: never) => void
  reject: (error: ApiError) => void
}

/**
 * Runs season jobs in a web worker. Falls back to the main thread where workers aren't available
 * or the worker crashes; a job in progress is never left waiting. A failed job comes back as the
 * ApiError it failed with, so the caller can still decide whether the server should answer.
 */
export function createSeasonsRunner(): SeasonsRunner {
  let worker: Worker | null = null
  let nextId = 0
  const waiting = new Map<number, Waiting>()

  const settle = ({ resolve, reject }: Waiting, reply: SeasonsReply) =>
    'error' in reply ? reject(new ApiError(reply.error.kind, reply.error.message, reply.error.status)) : resolve(reply.value as never)
  const onMainThread = (entry: Waiting) => void answer(entry.job).then((reply) => settle(entry, reply))

  function startWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null
    try {
      const created = new Worker(new URL('./seasons.worker.ts', import.meta.url), { type: 'module' })
      created.onmessage = (event: MessageEvent<SeasonsReply>) => {
        const entry = waiting.get(event.data.id)
        waiting.delete(event.data.id)
        if (entry) settle(entry, event.data)
      }
      created.onerror = () => {
        // Fall back to the main thread from now on, and finish anything the worker dropped.
        worker = null
        created.terminate()
        const dropped = [...waiting.values()]
        waiting.clear()
        dropped.forEach(onMainThread)
      }
      return created
    } catch {
      return null
    }
  }

  // ponytail: a screen that's left doesn't stop its job; the result is dropped. Cancel jobs if replays pile up.
  function run<T>(job: SeasonsJob): Promise<T> {
    worker ??= startWorker()
    return new Promise<T>((resolve, reject) => {
      const entry: Waiting = { job, resolve: resolve as (value: never) => void, reject }
      if (!worker) return onMainThread(entry)
      waiting.set(job.id, entry)
      worker.postMessage(job)
    })
  }

  return {
    months: (months, fresh) => run({ id: ++nextId, kind: 'months', months, fresh }),
    backtest: (job) => run({ id: ++nextId, kind: 'backtest', job }),
  }
}

let shared: SeasonsRunner | null = null

/** The app's one runner, started the first time a season is needed. */
export function seasonsRunner(): SeasonsRunner {
  return (shared ??= createSeasonsRunner())
}

/**
 * Every regular-season game of the months given (`YYYYMM`), from saved copies where they can be
 * reused and from ESPN otherwise; a game in two months counts once, the later month's copy winning.
 */
export async function seasonGames(months: string[], fresh: boolean): Promise<SeasonGame[]> {
  const thisMonth = leagueToday().slice(0, 6)
  const now = Date.now()
  const kept = new Map<string, SeasonGame[]>()
  for (const value of months) {
    const saved = readSaved<SeasonGame[]>(MONTH_KIND, value)
    if (saved && reusableMonth(saved.data, saved.savedAt, value, thisMonth, now)) kept.set(value, saved.data)
  }
  const missing = months.filter((value) => !kept.has(value))
  const downloaded = missing.length ? await seasonsRunner().months(missing, fresh) : new Map<string, SeasonGame[]>()
  for (const [value, games] of downloaded) writeSaved(MONTH_KIND, value, games, MONTHS_KEPT)

  const games = new Map<string, SeasonGame>()
  for (const value of months) for (const g of kept.get(value) ?? downloaded.get(value) ?? []) games.set(g.id, g)
  if (!games.size) throw new ApiError('server', 'ESPN returned no games for the season')
  return [...games.values()]
}
