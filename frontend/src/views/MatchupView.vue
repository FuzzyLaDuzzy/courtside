<script setup lang="ts">
import { ArrowLeftRight, BarChart3, FastForward, Play, RefreshCw, RotateCcw, Swords, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { MatchupTeam } from '@/api/types'
import TugChart from '@/components/charts/TugChart.vue'
import MarginHistogram from '@/components/sim/MarginHistogram.vue'
import SimBoxScore from '@/components/sim/SimBoxScore.vue'
import ScoreNumber from '@/components/ui/ScoreNumber.vue'
import SectionCard from '@/components/ui/SectionCard.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateMessage from '@/components/ui/StateMessage.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { matchupAccents } from '@/lib/colors'
import { prefersReducedMotion } from '@/lib/motion'
import { formatClock, type GameResult, playGame, prepareGame, type SeriesSummary, simulateMany } from '@/sim/game'
import { mulberry32, randomSeed } from '@/sim/random'
import { useLeagueStore } from '@/stores/league'
import { useSettingsStore } from '@/stores/settings'
import { useSimStore } from '@/stores/sim'

const route = useRoute()
const router = useRouter()
const league = useLeagueStore()
const sim = useSimStore()
const settings = useSettingsStore()
onMounted(() => {
  void league.loadTeams()
  void league.loadStandings()
})

// ------------------------------------------------------------- the two teams

const teams = computed(() => [...(league.teams.data?.teams ?? [])].sort((a, b) => a.displayName.localeCompare(b.displayName)))
const fromQuery = (key: 'away' | 'home') => {
  const value = route.query[key]
  return typeof value === 'string' && /^\d{1,12}$/.test(value) ? value : ''
}
/** No teams chosen yet: the two best records in the league. */
const defaults = computed(() => {
  const best = (league.standings.data?.conferences.flatMap((c) => c.entries) ?? []).sort(
    (a, b) => (b.winPct ?? 0) - (a.winPct ?? 0),
  )
  return { away: best[1]?.team.id ?? teams.value[0]?.id ?? '', home: best[0]?.team.id ?? teams.value[1]?.id ?? '' }
})
const awayId = computed(() => fromQuery('away') || defaults.value.away)
const homeId = computed(() => fromQuery('home') || defaults.value.home)

function choose(side: 'away' | 'home', id: string) {
  const other = side === 'away' ? homeId.value : awayId.value
  const query = side === 'away' ? { away: id, home: other } : { away: other, home: id }
  if (id === other) Object.assign(query, side === 'away' ? { home: awayId.value } : { away: homeId.value })
  void router.replace({ query })
}
const swap = () => void router.replace({ query: { away: homeId.value, home: awayId.value } })

const entry = computed(() => (awayId.value && homeId.value ? sim.matchup(awayId.value, homeId.value) : null))
const matchup = computed(() => entry.value?.data ?? null)
const prepared = computed(() => (matchup.value ? prepareGame(matchup.value) : null))
const accents = computed(() =>
  matchup.value
    ? matchupAccents(matchup.value.away.team, matchup.value.home.team, settings.theme)
    : { away: '#9aa3b5', home: '#9aa3b5' },
)
const out = (side: MatchupTeam) => side.players.filter((p) => p.injury?.toLowerCase() === 'out').map((p) => p.shortName)

// ------------------------------------------------------- one game, played out

const SECONDS_AT_1X = 48 // a whole game in 48 real seconds at 1x
const result = shallowRef<GameResult | null>(null)
const clock = ref(0)
const playing = ref(false)
const speed = ref<'1' | '4'>('1')
let frame = 0
const end = computed(() => result.value?.plays.at(-1)?.elapsed ?? 0)

function stop() {
  cancelAnimationFrame(frame)
  playing.value = false
}
function play() {
  if (!prepared.value) return
  stop()
  result.value = playGame(prepared.value, mulberry32(randomSeed()), { log: true })
  if (prefersReducedMotion()) {
    clock.value = end.value
    return
  }
  clock.value = 0
  playing.value = true
  let last = performance.now()
  const tick = (now: number) => {
    const rate = ((48 * 60) / SECONDS_AT_1X) * Number(speed.value)
    clock.value = Math.min(end.value, clock.value + ((now - last) / 1000) * rate)
    last = now
    if (clock.value < end.value) frame = requestAnimationFrame(tick)
    else playing.value = false
  }
  frame = requestAnimationFrame(tick)
}
function finish() {
  stop()
  clock.value = end.value
}
onBeforeUnmount(stop)

/** Plays that have "happened" so far. */
const shown = computed(() => {
  const plays = result.value?.plays ?? []
  let count = 0
  while (count < plays.length && plays[count]!.elapsed <= clock.value) count++
  return plays.slice(0, count)
})
const latest = computed(() => shown.value.at(-1) ?? null)
const finished = computed(() => !!result.value && !playing.value && clock.value >= end.value)
const periodOf = (elapsed: number) => (elapsed < 2880 ? Math.floor(elapsed / 720) + 1 : 5 + Math.floor((elapsed - 2880) / 300))
const periodLabel = (period: number) => (period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `${period - 4}OT`)
const status = computed(() => {
  if (!result.value) return ''
  if (finished.value) return result.value.periods > 4 ? `Final/${periodLabel(result.value.periods)}` : 'Final'
  const period = Math.min(periodOf(clock.value), result.value.periods)
  const start = period <= 4 ? (period - 1) * 720 : 2880 + (period - 5) * 300
  const length = period <= 4 ? 720 : 300
  return `${periodLabel(period)} ${formatClock(length - (clock.value - start))}`
})
const feed = computed(() => shown.value.slice(-12).reverse())
const flow = computed(() => {
  if (!result.value) return []
  const points = result.value.flow.filter(([t]) => t <= clock.value).map(([t, v]) => ({ t, v }))
  const lastMargin = points.at(-1)?.v ?? 0
  return [...points, { t: clock.value, v: lastMargin }]
})
const flowLimit = computed(() => {
  const biggest = Math.max(10, ...(result.value?.flow ?? []).map(([, m]) => Math.abs(m)))
  return Math.ceil((biggest + 2) / 5) * 5
})

const wide = useMediaQuery('(min-width: 1280px)')
const boxSide = ref<'away' | 'home'>('home')

// ---------------------------------------------------------- 1,000 games

const GAMES = 1000
const many = shallowRef<SeriesSummary | null>(null)
const crunching = ref(false)
async function simulateMany1000() {
  if (!prepared.value) return
  crunching.value = true
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 20)) // let the button show its busy state
  many.value = simulateMany(prepared.value, GAMES, randomSeed())
  crunching.value = false
}
const pct = (p: number) => `${Math.round(p * 100)}%`

// New teams: load their stats and clear the last results (declared last: it runs immediately).
watch(
  [awayId, homeId],
  ([away, home]) => {
    stop()
    result.value = null
    many.value = null
    if (away && home && away !== home) void sim.loadMatchup(away, home)
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <header>
      <p class="eyebrow flex items-center gap-1.5 text-accent"><Swords class="size-3.5" aria-hidden="true" /> Head-to-head simulator</p>
      <h1 class="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight uppercase sm:text-5xl">Matchup sim</h1>
      <p class="mt-2 max-w-2xl text-sm text-ink-muted">
        Any two teams, played out possession by possession from this season's stats: shooting, turnovers, rebounding and
        each player's own numbers, adjusted for the defense and home court.
      </p>
    </header>

    <!-- pick the teams -->
    <div class="glass mt-6 flex flex-col items-stretch gap-3 rounded-2xl p-3 sm:flex-row sm:items-center">
      <label class="flex min-w-0 flex-1 items-center gap-2">
        <span class="sr-only">Away team</span>
        <TeamLogo v-if="matchup" :team="matchup.away.team" :size="32" />
        <select
          :value="awayId"
          class="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 font-semibold"
          data-testid="matchup-away"
          @change="choose('away', ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.displayName }}</option>
        </select>
      </label>
      <button
        type="button"
        class="mx-auto grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-muted transition hover:text-ink"
        aria-label="Swap home and away"
        title="Swap home and away"
        @click="swap"
      >
        <ArrowLeftRight class="size-4 rotate-90 sm:rotate-0" />
      </button>
      <label class="flex min-w-0 flex-1 items-center gap-2">
        <span class="sr-only">Home team</span>
        <span class="text-xs font-semibold text-ink-dim">@</span>
        <TeamLogo v-if="matchup" :team="matchup.home.team" :size="32" />
        <select
          :value="homeId"
          class="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 font-semibold"
          data-testid="matchup-home"
          @change="choose('home', ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.displayName }}</option>
        </select>
      </label>
    </div>

    <div v-if="entry?.status === 'error' && !matchup" class="mt-6">
      <StateMessage :icon="TriangleAlert" title="Couldn't load season stats" body="The data provider may be having trouble." tone="error">
        <UiButton variant="primary" @click="sim.loadMatchup(awayId, homeId, { fresh: true })"><RefreshCw class="size-4" /> Try again</UiButton>
      </StateMessage>
    </div>
    <div v-else-if="!matchup" class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2" aria-busy="true" aria-label="Loading season stats">
      <div v-for="n in 2" :key="n" class="skeleton h-72 rounded-2xl" />
    </div>

    <template v-else>
      <p v-if="out(matchup.away).length || out(matchup.home).length" class="mt-3 text-xs text-ink-muted">
        Out tonight:
        {{ [...out(matchup.away), ...out(matchup.home)].join(', ') }}. They sit out the simulation.
      </p>

      <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <!-- one game -->
        <SectionCard title="Play it out" solid>
          <template #aside>
            <SegmentedControl
              v-model="speed"
              :options="[
                { value: '1', label: '1×' },
                { value: '4', label: '4×' },
              ]"
              label="Speed"
            />
          </template>

          <div class="flex items-center justify-between gap-2 rounded-2xl bg-surface px-3 py-4 sm:gap-3 sm:px-4" data-testid="sim-scoreboard">
            <div class="flex min-w-0 items-center gap-3">
              <TeamLogo :team="matchup.away.team" :size="44" fluid class="size-8 shrink-0 sm:size-11" />
              <div class="min-w-0">
                <div class="font-display text-lg leading-none font-bold sm:text-xl">{{ matchup.away.team.abbreviation }}</div>
                <div class="text-xs whitespace-nowrap text-ink-muted">{{ matchup.away.record }}</div>
              </div>
            </div>
            <div class="text-center">
              <div class="font-display text-3xl leading-none font-extrabold whitespace-nowrap tabular sm:text-5xl">
                <ScoreNumber :value="latest?.awayScore ?? (result ? 0 : null)" />
                <span class="mx-1 text-ink-dim">–</span>
                <ScoreNumber :value="latest?.homeScore ?? (result ? 0 : null)" />
              </div>
              <div class="mt-1 text-xs font-semibold" :class="playing ? 'text-live' : 'text-ink-muted'" data-testid="sim-status">
                {{ status || 'Tip-off when you are' }}
              </div>
            </div>
            <div class="flex min-w-0 items-center justify-end gap-3 text-right">
              <div class="min-w-0">
                <div class="font-display text-lg leading-none font-bold sm:text-xl">{{ matchup.home.team.abbreviation }}</div>
                <div class="text-xs whitespace-nowrap text-ink-muted">{{ matchup.home.record }}</div>
              </div>
              <TeamLogo :team="matchup.home.team" :size="44" fluid class="size-8 shrink-0 sm:size-11" />
            </div>
          </div>

          <div class="mt-4 flex flex-wrap gap-2">
            <UiButton variant="primary" data-testid="sim-play" @click="play">
              <component :is="result ? RotateCcw : Play" class="size-4" /> {{ result ? 'Play again' : 'Play the game' }}
            </UiButton>
            <UiButton v-if="playing" @click="finish"><FastForward class="size-4" /> Skip to the end</UiButton>
          </div>

          <template v-if="result">
            <h3 class="mt-5 mb-1 text-xs font-semibold text-ink-dim uppercase">Scoring margin</h3>
            <TugChart
              :points="flow"
              :min="-flowLimit"
              :max="flowLimit"
              :mid="0"
              :periods="Math.max(4, result.periods)"
              :top-color="accents.home"
              :bottom-color="accents.away"
              :top-label="`${matchup.home.team.abbreviation} ahead`"
              :bottom-label="`${matchup.away.team.abbreviation} ahead`"
              :label="`Scoring margin through the simulated game, ${status}`"
              :height="150"
              step
            >
              <template #tooltip="{ point }">
                <span class="font-semibold">{{ periodLabel(periodOf(point.t)) }}</span> ·
                {{ point.v === 0 ? 'Tied' : `${point.v > 0 ? matchup.home.team.abbreviation : matchup.away.team.abbreviation} by ${Math.abs(point.v)}` }}
              </template>
            </TugChart>

            <h3 class="mt-4 mb-2 text-xs font-semibold text-ink-dim uppercase">Play-by-play</h3>
            <ol class="space-y-1 text-sm" aria-live="off" data-testid="sim-feed">
              <li v-for="play in feed" :key="`${play.elapsed}-${play.text}`" class="flex gap-3" :class="play.points ? '' : 'text-ink-muted'">
                <span class="w-16 shrink-0 text-xs text-ink-dim tabular">{{ periodLabel(play.period) }} {{ play.clock }}</span>
                <span class="size-2 shrink-0 translate-y-1.5 rounded-full" :style="{ background: play.side === 'home' ? accents.home : accents.away }" aria-hidden="true" />
                <span class="min-w-0 flex-1" :class="play.points ? 'font-semibold' : ''">{{ play.text }}</span>
                <span class="shrink-0 text-xs tabular">{{ play.awayScore }}-{{ play.homeScore }}</span>
              </li>
            </ol>
          </template>
          <p v-else class="mt-4 text-sm text-ink-muted">Every game comes out different. Play it a few times.</p>
        </SectionCard>

        <!-- many games -->
        <SectionCard :title="`${GAMES.toLocaleString()} games`" solid>
          <p class="-mt-1 mb-4 text-sm text-ink-muted">Play this matchup a thousand times to see how often each team wins and by how much.</p>
          <UiButton variant="primary" :disabled="crunching" data-testid="sim-many" @click="simulateMany1000">
            <BarChart3 class="size-4" /> {{ crunching ? 'Simulating…' : many ? 'Run again' : `Simulate ${GAMES.toLocaleString()} games` }}
          </UiButton>

          <div v-if="many" class="mt-5 space-y-5" data-testid="sim-many-result">
            <div class="grid grid-cols-2 gap-3">
              <div v-for="side in (['away', 'home'] as const)" :key="side" class="rounded-xl bg-surface p-3">
                <div class="flex items-center gap-2 text-sm font-semibold">
                  <TeamLogo :team="matchup[side].team" :size="22" /> {{ matchup[side].team.abbreviation }} wins
                </div>
                <div class="mt-1 font-display text-4xl leading-none font-extrabold tabular" data-testid="sim-win-pct">
                  {{ pct(side === 'home' ? many.homeWins / many.games : 1 - many.homeWins / many.games) }}
                </div>
                <div class="mt-1 text-xs text-ink-muted tabular">Avg {{ (side === 'home' ? many.avgHome : many.avgAway).toFixed(1) }} pts</div>
              </div>
            </div>

            <div>
              <h3 class="mb-2 text-xs font-semibold text-ink-dim uppercase">Final margins</h3>
              <MarginHistogram
                :margins="many.margins"
                :away-label="matchup.away.team.abbreviation"
                :home-label="matchup.home.team.abbreviation"
                :away-color="accents.away"
                :home-color="accents.home"
              />
              <p class="mt-2 text-xs text-ink-muted">{{ pct(many.overtimes / many.games) }} went to overtime.</p>
            </div>

            <div>
              <h3 class="mb-2 text-xs font-semibold text-ink-dim uppercase">Projected leaders</h3>
              <div class="space-y-3">
                <ul v-for="side in (['away', 'home'] as const)" :key="side" class="space-y-1 text-sm" :aria-label="`${matchup[side].team.displayName} leaders`">
                  <li v-for="p in many.leaders[side].slice(0, 3)" :key="p.id" class="flex items-center gap-2">
                    <span class="size-2 shrink-0 rounded-full" :style="{ background: accents[side] }" aria-hidden="true" />
                    <span class="min-w-0 flex-1 truncate font-semibold">{{ p.shortName }}</span>
                    <span class="shrink-0 text-ink-muted tabular">
                      <b class="text-ink">{{ p.pts.toFixed(1) }}</b> pts · {{ p.reb.toFixed(1) }} reb · {{ p.ast.toFixed(1) }} ast
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard v-if="finished && result" class="mt-6" title="Box score" solid>
        <template v-if="!wide" #aside>
          <SegmentedControl
            v-model="boxSide"
            :options="[
              { value: 'away', label: matchup.away.team.abbreviation },
              { value: 'home', label: matchup.home.team.abbreviation },
            ]"
            label="Team"
          />
        </template>
        <div class="grid grid-cols-1 gap-8 xl:grid-cols-2">
          <template v-for="side in (['away', 'home'] as const)" :key="side">
            <SimBoxScore v-if="wide || boxSide === side" :lines="result.box[side]" :team="matchup[side].team" />
          </template>
        </div>
      </SectionCard>
    </template>
  </div>
</template>
