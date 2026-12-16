<script setup lang="ts">
import type { PlayerGame } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { LEAGUE_TZ } from '@/lib/dates'
import { fmtInt, fmtMadeAttempted } from '@/lib/stats'

defineProps<{ games: PlayerGame[] }>()

// League day (US Eastern), matching how Home groups games.
const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: LEAGUE_TZ })
const fmtDate = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : '–')
const score = (g: PlayerGame) =>
  g.teamScore != null && g.opponentScore != null ? `${g.teamScore}-${g.opponentScore}` : ''

const COLUMNS = [
  { key: 'min', label: 'MIN', get: (g: PlayerGame) => fmtInt(g.stats.minutes) },
  { key: 'pts', label: 'PTS', get: (g: PlayerGame) => fmtInt(g.stats.points), strong: true },
  { key: 'reb', label: 'REB', get: (g: PlayerGame) => fmtInt(g.stats.reb) },
  { key: 'ast', label: 'AST', get: (g: PlayerGame) => fmtInt(g.stats.ast) },
  { key: 'stl', label: 'STL', get: (g: PlayerGame) => fmtInt(g.stats.stl) },
  { key: 'blk', label: 'BLK', get: (g: PlayerGame) => fmtInt(g.stats.blk) },
  { key: 'fg', label: 'FG', get: (g: PlayerGame) => fmtMadeAttempted(g.stats.fgm, g.stats.fga) },
  { key: 'tp', label: '3PT', get: (g: PlayerGame) => fmtMadeAttempted(g.stats.tpm, g.stats.tpa) },
  { key: 'ft', label: 'FT', get: (g: PlayerGame) => fmtMadeAttempted(g.stats.ftm, g.stats.fta) },
]
</script>

<template>
  <p v-if="!games.length" class="py-6 text-center text-sm text-ink-muted">No games played this season yet.</p>
  <div v-else class="-mx-4 overflow-x-auto scroll-fade-x sm:mx-0">
    <table class="w-full min-w-[620px] text-sm tabular" data-testid="game-log">
      <caption class="sr-only">Last {{ games.length }} games</caption>
      <thead>
        <tr class="text-[11px] text-ink-dim uppercase">
          <th scope="col" class="sticky left-0 z-10 bg-canvas-raised py-2 pr-2 pl-4 text-left font-semibold sm:pl-0">Date</th>
          <th scope="col" class="px-2 py-2 text-left font-semibold">Opp</th>
          <th scope="col" class="px-2 py-2 text-left font-semibold">Result</th>
          <th v-for="c in COLUMNS" :key="c.key" scope="col" class="px-2 py-2 text-right font-semibold">{{ c.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="game in games" :key="game.id" class="group border-t border-line">
          <th scope="row" class="sticky left-0 z-10 bg-canvas-raised py-2 pr-2 pl-4 text-left font-medium whitespace-nowrap group-hover:bg-row-hover sm:pl-0">
            <RouterLink :to="{ name: 'game', params: { id: game.id } }" class="hover:text-accent">
              {{ fmtDate(game.date) }}
            </RouterLink>
          </th>
          <td class="px-2 py-2 whitespace-nowrap group-hover:bg-row-hover">
            <span class="flex items-center gap-1.5">
              <span class="w-3 text-xs text-ink-dim">{{ game.home === false ? '@' : 'vs' }}</span>
              <TeamLogo v-if="game.opponent" :team="game.opponent" :size="18" />
              <span class="font-medium">{{ game.opponent?.abbreviation ?? '?' }}</span>
            </span>
          </td>
          <td class="px-2 py-2 whitespace-nowrap group-hover:bg-row-hover">
            <span
              v-if="game.result"
              class="font-semibold"
              :class="game.result === 'W' ? 'text-win' : game.result === 'L' ? 'text-live' : 'text-ink-muted'"
            >
              {{ game.result }}
            </span>
            <span class="ml-1 text-ink-muted">{{ score(game) }}</span>
          </td>
          <td
            v-for="c in COLUMNS"
            :key="c.key"
            class="px-2 py-2 text-right whitespace-nowrap group-hover:bg-row-hover"
            :class="c.strong ? 'font-semibold text-ink' : 'text-ink-muted'"
          >
            {{ c.get(game) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
