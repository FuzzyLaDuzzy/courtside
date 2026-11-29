<script setup lang="ts">
import { ArrowRight, Swords } from '@lucide/vue'
import { computed } from 'vue'
import type { GameSummary, WinProbability } from '@/api/types'
import TugChart from '@/components/charts/TugChart.vue'

/** How each team's chances moved through the game (ESPN's model), or the pre-game prediction. */
const props = defineProps<{ game: GameSummary; winProbability: WinProbability | null; accents: { away: string; home: string } }>()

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
