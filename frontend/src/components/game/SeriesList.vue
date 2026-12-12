<script setup lang="ts">
import type { SeasonSeries, SeriesGame, TeamRef } from '@/api/types'
import { dateFormatter } from '@/lib/dates'

/** Every meeting of the two teams this season (and, in the playoffs, this round): this game marked. */
const props = defineProps<{ series: SeasonSeries[]; gameId: string; away: TeamRef; home: TeamRef }>()

const abbr = (teamId: string) =>
  [props.away, props.home].find((t) => t.id === teamId)?.abbreviation ?? teamId
/** Scores only for games being played or won: ESPN scores unplayed and postponed games 0-0. */
const scored = (g: SeriesGame) =>
  g.awayScore !== null && g.homeScore !== null && (g.state === 'in' || (g.state === 'post' && g.winnerId !== null))
const scoreClass = (g: SeriesGame, teamId: string) => (g.winnerId === teamId ? 'font-bold text-ink' : '')
const day = (g: SeriesGame) => dateFormatter(undefined, { month: 'short', day: 'numeric' }).format(new Date(g.date))
const when = (g: SeriesGame) =>
  g.state === 'pre' ? dateFormatter(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(g.date)) : g.status
</script>

<template>
  <div class="space-y-5">
    <div v-for="s in series" :key="s.title">
      <h3 v-if="series.length > 1" class="mb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">{{ s.title }}</h3>
      <p v-if="s.summary" class="mb-2 text-sm font-semibold">{{ s.summary }}</p>
      <ol class="divide-y divide-line">
        <li v-for="g in s.games" :key="g.id" data-testid="series-game">
          <component
            :is="g.id === gameId ? 'div' : 'RouterLink'"
            v-bind="g.id === gameId ? {} : { to: { name: 'game', params: { id: g.id } } }"
            class="flex items-center gap-3 py-2 text-sm text-ink-muted"
            :class="g.id === gameId ? '' : 'hover:text-ink'"
          >
            <span class="w-14 shrink-0 text-xs">{{ day(g) }}</span>
            <span v-if="scored(g)" class="min-w-0 flex-1 tabular">
              {{ abbr(g.awayId) }} <span :class="scoreClass(g, g.awayId)">{{ g.awayScore }}</span> @ {{ abbr(g.homeId) }}
              <span :class="scoreClass(g, g.homeId)">{{ g.homeScore }}</span>
            </span>
            <span v-else class="min-w-0 flex-1">{{ abbr(g.awayId) }} @ {{ abbr(g.homeId) }}</span>
            <span v-if="g.id === gameId" class="rounded-full bg-accent/15 px-2 py-px text-[11px] font-semibold text-accent">This game</span>
            <span class="shrink-0 text-xs">{{ when(g) }}</span>
          </component>
        </li>
      </ol>
    </div>
  </div>
</template>
