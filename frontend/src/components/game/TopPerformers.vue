<script setup lang="ts">
import { computed } from 'vue'
import type { TeamBox, TeamRef } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { fmtInt, fmtMadeAttempted, topPerformers } from '@/lib/stats'

const props = defineProps<{
  boxes: { team: TeamRef; box: TeamBox; accent: string }[]
}>()

const rows = computed(() =>
  props.boxes.flatMap(({ team, box, accent }) =>
    topPerformers(box, 2).map((performer) => ({ ...performer, team, accent })),
  ),
)
</script>

<template>
  <ul v-if="rows.length" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
    <li v-for="(row, i) in rows" :key="row.player.id" class="rise" :style="{ '--i': i }">
      <RouterLink
        :to="{ name: 'player', params: { id: row.player.id } }"
        class="lift flex items-center gap-2 rounded-xl border border-line bg-surface p-3 sm:gap-3"
        data-testid="top-performer"
      >
        <!-- The team's logo rides on the headshot, leaving the name and shooting line the whole width. -->
        <span class="relative shrink-0">
          <Headshot :src="row.player.headshot" :name="row.player.name" :size="40" :color="row.accent" />
          <TeamLogo :team="row.team" :size="18" class="absolute -right-1.5 -bottom-1 rounded-full bg-surface p-px" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="leading-tight font-semibold wrap-break-word">{{ row.player.shortName }}</div>
          <!-- Each figure stays whole; on a narrow card the line wraps between them. -->
          <div class="mt-0.5 flex flex-wrap gap-x-2 text-xs text-ink-muted tabular">
            <span>{{ fmtMadeAttempted(row.stats.fgm, row.stats.fga) }} FG</span>
            <span>{{ fmtMadeAttempted(row.stats.tpm, row.stats.tpa) }} 3PT</span>
            <span v-if="row.stats.minutes != null">{{ row.stats.minutes }} MIN</span>
          </div>
        </div>
        <dl class="flex shrink-0 gap-1.5 text-center sm:gap-3">
          <div v-for="stat in ['PTS', 'REB', 'AST'] as const" :key="stat" class="w-7 sm:w-8">
            <dt class="eyebrow text-[10px] text-ink-dim">{{ stat }}</dt>
            <dd class="font-display text-2xl leading-none font-extrabold">
              {{ fmtInt(stat === 'PTS' ? row.stats.points : stat === 'REB' ? row.stats.reb : row.stats.ast) }}
            </dd>
          </div>
        </dl>
      </RouterLink>
    </li>
  </ul>
  <p v-else class="text-sm text-ink-muted">No player stats yet.</p>
</template>
