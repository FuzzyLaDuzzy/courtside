<script setup lang="ts">
import { computed } from 'vue'
import type { GameSummary } from '@/api/types'
import StatusPill from '@/components/ui/StatusPill.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { dayInZone, LEAGUE_TZ } from '@/lib/dates'
import { gameStatusView } from '@/lib/gameStatus'
import { fromTeamView } from '@/lib/standings'

const props = defineProps<{ games: GameSummary[]; teamId: string; empty: string }>()

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: LEAGUE_TZ })

const rows = computed(() =>
  props.games.map((game) => {
    const start = game.date ? new Date(game.date) : null
    return {
      game,
      view: fromTeamView(game, props.teamId),
      day: start ? dayFmt.format(start) : 'TBD',
      status: gameStatusView(game, start ? dayInZone(start, LEAGUE_TZ) : ''),
    }
  }),
)
</script>

<template>
  <p v-if="!rows.length" class="py-4 text-sm text-ink-muted">{{ empty }}</p>
  <ul v-else class="-mx-2 divide-y divide-line">
    <li v-for="({ game, view, day, status }, i) in rows" :key="game.id" class="rise" :style="{ '--i': i }">
      <RouterLink
        :to="{ name: 'game', params: { id: game.id } }"
        class="flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-surface"
        data-testid="team-game"
      >
        <span class="w-[4.75rem] shrink-0 text-xs text-ink-muted sm:w-[5.5rem]">{{ day }}</span>
        <span class="w-5 shrink-0 text-xs text-ink-dim">{{ view.isHome ? 'vs' : '@' }}</span>
        <TeamLogo :team="view.opponent.team" :size="26" />
        <span class="flex min-w-0 flex-1 items-baseline gap-2">
          <span class="shrink-0 font-display text-lg font-bold">{{ view.opponent.team.abbreviation }}</span>
          <span class="hidden truncate text-sm text-ink-muted sm:inline">{{ view.opponent.team.name }}</span>
        </span>
        <span class="shrink-0 text-right text-sm tabular">
          <template v-if="game.status.state === 'post'">
            <span class="font-semibold" :class="view.result === 'W' ? 'text-win' : 'text-live'">{{ view.result ?? '' }}</span>
            <span class="ml-1.5 font-medium">{{ view.teamScore }}-{{ view.opponentScore }}</span>
          </template>
          <StatusPill v-else-if="game.status.state === 'in'" :status="status" />
          <template v-else>
            <span class="font-medium">{{ status.label }}</span>
            <span v-if="game.broadcast" class="block max-w-[5.5rem] truncate text-[11px] text-ink-dim sm:max-w-[8rem]">{{ game.broadcast }}</span>
          </template>
        </span>
      </RouterLink>
    </li>
  </ul>
</template>
