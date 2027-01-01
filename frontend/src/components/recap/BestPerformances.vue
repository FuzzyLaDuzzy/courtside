<script setup lang="ts">
import { computed } from 'vue'
import type { BestLine, GameSummary } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { teamAccent } from '@/lib/colors'
import { otherStats } from '@/lib/recap'
import { fmtMadeAttempted } from '@/lib/stats'
import { useSettingsStore } from '@/stores/settings'

/** A day's best performances, the first one large. */
const props = defineProps<{ lines: (BestLine & { gameId: string })[]; games: GameSummary[] }>()
const settings = useSettingsStore()

const rows = computed(() =>
  props.lines.flatMap((line) => {
    const game = props.games.find((g) => g.id === line.gameId)
    if (!game) return []
    const [own, other] = game.home.team.id === line.teamId ? [game.home, game.away] : [game.away, game.home]
    const won = (own.score ?? 0) > (other.score ?? 0)
    return [
      {
        ...line,
        team: own.team,
        result: `${own.team.abbreviation} ${won ? 'beat' : 'lost to'} ${other.team.abbreviation} ${own.score}–${other.score}`,
      },
    ]
  }),
)
const top = computed(() => rows.value[0])
</script>

<template>
  <div class="glass overflow-hidden rounded-2xl">
    <RouterLink
      v-if="top"
      :to="{ name: 'player', params: { id: top.id } }"
      class="group relative block min-h-52 overflow-hidden p-4 transition hover:bg-surface sm:min-h-60 sm:p-6"
      :style="{ backgroundImage: `radial-gradient(120% 140% at 100% 100%, ${teamAccent(top.team, settings.theme)}38, transparent 62%)` }"
    >
      <div class="relative z-10 max-w-[62%]">
        <p class="font-display text-2xl leading-none font-bold sm:text-3xl">{{ top.name }}</p>
        <p class="mt-2 flex items-center gap-1.5 text-xs text-ink-muted sm:text-sm">
          <TeamLogo :team="top.team" :size="18" :morph="false" /> {{ top.result }}
        </p>
        <p class="mt-4 font-display text-6xl leading-none font-extrabold tabular sm:text-7xl">
          {{ top.stats.points }}<span class="ml-1.5 text-2xl text-ink-muted">PTS</span>
        </p>
        <p class="mt-2 text-sm font-semibold tabular">{{ otherStats(top.stats) }}</p>
        <p class="mt-0.5 text-xs text-ink-muted tabular">
          {{ fmtMadeAttempted(top.stats.fgm, top.stats.fga) }} FG · {{ fmtMadeAttempted(top.stats.tpm, top.stats.tpa) }} 3PT
        </p>
      </div>
      <div
        class="pointer-events-none absolute right-0 bottom-0 origin-bottom-right drop-shadow-[0_10px_18px_rgb(0_0_0/0.35)] transition-transform duration-300 group-hover:scale-[1.03]"
      >
        <!-- One photo, scaled down on phones: it's the one that flies to the player's page. -->
        <Headshot :src="top.headshot" :name="top.name" :size="196" :color="top.team.color" class="origin-bottom-right max-sm:scale-70" />
      </div>
    </RouterLink>

    <ol class="border-t border-line px-2 py-1.5" start="2">
      <li v-for="(row, i) in rows.slice(1)" :key="row.id">
        <RouterLink :to="{ name: 'player', params: { id: row.id } }" class="flex min-h-14 items-center gap-3 rounded-lg px-2 py-1 transition hover:bg-surface">
          <span class="w-4 text-right font-display text-sm font-bold text-ink-dim tabular">{{ i + 2 }}</span>
          <Headshot :src="row.headshot" :name="row.name" :size="34" :color="row.team.color" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm leading-tight font-medium">{{ row.name }}</span>
            <span class="block truncate text-xs text-ink-muted tabular">{{ row.team.abbreviation }} · {{ otherStats(row.stats) }}</span>
          </span>
          <span class="font-display text-2xl leading-none font-bold tabular">{{ row.stats.points }}<span class="ml-1 text-xs text-ink-muted">PTS</span></span>
        </RouterLink>
      </li>
    </ol>
  </div>
</template>
