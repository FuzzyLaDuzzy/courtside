<script setup lang="ts">
import { ArrowRight, Flame, Swords, Zap } from '@lucide/vue'
import { computed } from 'vue'
import type { GameRating, GameSummary, Run, WinProbability } from '@/api/types'
import TugChart from '@/components/charts/TugChart.vue'
import { BADGE_AT, comebackLine, runLine } from '@/lib/flow'

/** How each team's chances moved through the game (ESPN's model), or the pre-game prediction. */
const props = defineProps<{
  game: GameSummary
  winProbability: WinProbability | null
  accents: { away: string; home: string }
  /** How exciting it was (or is), and the scoring runs (lib/flow.ts). */
  rating?: GameRating | null
  runs?: Run[]
}>()

const away = computed(() => props.game.away.team)
const home = computed(() => props.game.home.team)
const points = computed(() => props.winProbability?.points ?? [])
const started = computed(() => points.value.length > 1)
const series = computed(() => points.value.map((p) => ({ t: p.elapsed, v: p.home })))
const periods = computed(() => Math.max(4, ...points.value.map((p) => p.period)))

const pregame = computed(() => props.winProbability?.pregameHome ?? (started.value ? points.value[0]!.home : null))
const now = computed(() => points.value.at(-1)?.home ?? null)
const pct = (p: number) => `${Math.round(p * 100)}%`
const favorite = (home: number) => (home >= 0.5 ? `${props.game.home.team.abbreviation} ${pct(home)}` : `${props.game.away.team.abbreviation} ${pct(1 - home)}`)

/** The biggest single swing toward either side, for a line under the chart. */
const swing = computed(() => {
  let best: { from: number; to: number; index: number } | null = null
  for (let i = 1; i < points.value.length; i++) {
    const change = Math.abs(points.value[i]!.home - points.value[i - 1]!.home)
    if (!best || change > Math.abs(best.to - best.from)) best = { from: points.value[i - 1]!.home, to: points.value[i]!.home, index: i }
  }
  return best && Math.abs(best.to - best.from) >= 0.08 ? best : null
})
// ------------------------------------------------------------------ game flow

const accentOf = (teamId: string) => (teamId === props.game.home.team.id ? props.accents.home : props.accents.away)
const runLines = computed(() => (props.runs ?? []).map((run) => ({ ...runLine(run, props.game), color: accentOf(run.teamId) })))
const bands = computed(() => (props.runs ?? []).map((run) => ({ from: run.startElapsed, to: run.endElapsed, color: accentOf(run.teamId) })))
const final = computed(() => (props.game.status.state === 'post' && props.rating?.final ? props.rating : null))
const live = computed(() => (props.game.status.state === 'in' && props.rating && !props.rating.final ? props.rating : null))
const liveRun = computed(() => (live.value?.currentRun ? runLine(live.value.currentRun, props.game) : null))
const comeback = computed(() => (final.value ? comebackLine(props.game, final.value) : null))

const periodName = (period: number) => (period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `${period - 4}OT`)

const summary = computed(() => {
  const parts = [`Win probability, ${away.value.abbreviation} at ${home.value.abbreviation}.`]
  if (pregame.value != null) parts.push(`Before tip-off: ${favorite(pregame.value)}.`)
  if (now.value != null && started.value) parts.push(`${props.game.status.state === 'post' ? 'Final' : 'Now'}: ${favorite(now.value)}.`)
  return parts.join(' ')
})
</script>

<template>
  <section class="rounded-2xl border border-line bg-canvas-raised p-4 sm:p-5" aria-labelledby="wp-title" data-testid="win-probability">
    <header class="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id="wp-title" class="font-display text-xl font-bold tracking-tight uppercase">
        {{ started ? 'Win probability' : 'Matchup predictor' }}
      </h2>
      <p v-if="pregame != null && started" class="text-xs text-ink-muted">Before tip-off: {{ favorite(pregame) }}</p>
    </header>

    <!-- how exciting it was: a rating once it's over -->
    <div v-if="final && final.score != null" class="mb-3 flex flex-wrap items-center gap-2" data-testid="game-rating">
      <!-- warm, with a flame, for the games worth a badge on Scores; plain for the rest -->
      <span
        class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold"
        :class="final.score >= BADGE_AT ? 'bg-hot/12 text-hot' : 'border border-line-strong text-ink'"
      >
        <Flame v-if="final.score >= BADGE_AT" class="size-4" aria-hidden="true" />
        {{ final.label }}
        <span class="tabular">{{ final.score.toFixed(1) }}<span class="text-xs font-medium opacity-75">/10</span></span>
      </span>
      <span v-for="tag in final.tags" :key="tag" class="rounded-full border border-line px-2 py-0.5 text-xs text-ink-muted">{{ tag }}</span>
      <span v-if="comeback" class="text-xs text-ink-muted">{{ comeback }}</span>
    </div>
    <!-- and while it's live: a run still going, a close finish coming -->
    <div v-else-if="liveRun || live?.closeLate" class="mb-3 flex flex-wrap items-center gap-2" data-testid="game-live-flow">
      <span v-if="liveRun" class="inline-flex items-center gap-1.5 rounded-full bg-hot/12 px-2.5 py-1 text-sm font-semibold text-hot">
        <Zap class="size-4" aria-hidden="true" /> {{ liveRun.abbreviation }} on a {{ liveRun.score }} run
        <span class="text-xs font-medium opacity-75">{{ liveRun.when }}</span>
      </span>
      <span v-if="live?.closeLate" class="inline-flex items-center gap-1.5 rounded-full bg-hot/12 px-2.5 py-1 text-sm font-semibold text-hot">
        <Flame class="size-4" aria-hidden="true" /> Close game
      </span>
    </div>

    <TugChart
      v-if="started"
      :points="series"
      :min="0"
      :max="1"
      :mid="0.5"
      :periods="periods"
      :top-color="accents.home"
      :bottom-color="accents.away"
      :top-label="home.abbreviation"
      :bottom-label="away.abbreviation"
      :label="summary"
      :bands="bands"
      data-testid="win-probability-chart"
    >
      <template #tooltip="{ index }">
        <div class="font-semibold">
          {{ periodName(points[index]!.period) }} {{ points[index]!.clock }} · {{ away.abbreviation }} {{ points[index]!.awayScore }}–{{
            points[index]!.homeScore
          }}
          {{ home.abbreviation }}
        </div>
        <div class="mt-1 flex gap-3 text-ink-muted tabular">
          <span class="flex items-center gap-1.5"><span class="size-2 rounded-sm" :style="{ background: accents.home }" />{{ home.abbreviation }} <b class="text-ink">{{ pct(points[index]!.home) }}</b></span>
          <span class="flex items-center gap-1.5"><span class="size-2 rounded-sm" :style="{ background: accents.away }" />{{ away.abbreviation }} <b class="text-ink">{{ pct(1 - points[index]!.home) }}</b></span>
        </div>
      </template>
    </TugChart>

    <!-- before tip-off: a single split bar -->
    <div v-else-if="pregame != null" class="space-y-2" role="img" :aria-label="summary">
      <div class="flex justify-between text-sm font-semibold tabular">
        <span>{{ away.abbreviation }} {{ pct(1 - pregame) }}</span>
        <span>{{ pct(pregame) }} {{ home.abbreviation }}</span>
      </div>
      <div class="flex h-3 gap-0.5 overflow-hidden rounded-full">
        <span class="rounded-l-full" :style="{ width: pct(1 - pregame), background: accents.away }" />
        <span class="rounded-r-full" :style="{ width: pct(pregame), background: accents.home }" />
      </div>
    </div>
    <p v-else class="text-sm text-ink-muted">No prediction for this game yet.</p>

    <!-- the biggest runs, in order (shaded on the chart in the team's colour) -->
    <ol v-if="started && runLines.length" class="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2" aria-label="Scoring runs" data-testid="game-runs">
      <li v-for="(run, i) in runLines" :key="i" class="flex items-start gap-2.5">
        <span class="mt-1.5 size-2.5 shrink-0 rounded-sm" :style="{ background: run.color }" aria-hidden="true" />
        <span class="min-w-0">
          <span class="font-semibold text-ink">{{ run.title }}</span>
          <span v-if="run.ongoing" class="ml-1.5 text-xs font-semibold text-hot">still going</span>
          <span class="block text-xs text-ink-muted tabular">{{ run.when }} · {{ run.swing }}</span>
        </span>
      </li>
    </ol>

    <footer class="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-ink-muted">
      <span v-if="swing">
        Biggest swing: {{ periodName(points[swing.index]!.period) }} {{ points[swing.index]!.clock }},
        {{ favorite(swing.from) }} → {{ favorite(swing.to) }}
      </span>
      <span v-else>Probabilities from ESPN's game model.</span>
      <RouterLink
        :to="{ name: 'matchup', query: { away: away.id, home: home.id } }"
        class="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
        data-testid="simulate-link"
      >
        <Swords class="size-3.5" aria-hidden="true" /> {{ game.status.state === 'pre' ? 'Simulate this game' : 'Replay it in the simulator' }}
        <ArrowRight class="size-3.5" aria-hidden="true" />
      </RouterLink>
    </footer>
  </section>
</template>
