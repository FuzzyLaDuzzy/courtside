<script setup lang="ts">
import { computed } from 'vue'
import type { Leader, TeamLeaders, TeamRef } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'
import TeamLogo from '@/components/ui/TeamLogo.vue'

const props = defineProps<{ teams: { team: TeamRef; leaders: TeamLeaders | undefined; accent: string }[] }>()

/** One row per player: someone who leads points and assists shows once, with both. */
const columns = computed(() =>
  props.teams.map((entry) => {
    const players = new Map<string, { leader: Leader; stats: Leader[] }>()
    for (const l of entry.leaders?.leaders ?? []) {
      const player = players.get(l.athleteId)
      if (player) player.stats.push(l)
      else players.set(l.athleteId, { leader: l, stats: [l] })
    }
    return { ...entry, players: [...players.values()] }
  }),
)
</script>

<template>
  <!-- Side by side only when each team gets room for full names (not in the half-width desktop card). -->
  <div class="@container">
    <div class="grid grid-cols-1 gap-5 @lg:grid-cols-2">
      <div v-for="entry in columns" :key="entry.team.id">
        <div class="mb-2 flex items-center gap-2 text-sm font-semibold">
          <TeamLogo :team="entry.team" :size="20" />
          {{ entry.team.displayName }}
        </div>
        <ul v-if="entry.players.length" class="space-y-2">
          <li v-for="p in entry.players" :key="p.leader.athleteId">
            <RouterLink
              :to="{ name: 'player', params: { id: p.leader.athleteId } }"
              class="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 transition hover:bg-surface-2"
            >
              <Headshot :src="p.leader.headshot" :name="p.leader.name" :size="36" :color="entry.accent" />
              <span class="min-w-0 flex-1 truncate font-medium">{{ p.leader.shortName }}</span>
              <span class="flex flex-col items-end">
                <span v-for="s in p.stats" :key="s.stat" class="leading-tight">
                  <span class="font-display text-xl font-extrabold">{{ s.value }}</span>
                  <span class="ml-1 text-xs text-ink-muted">{{ s.stat }}</span>
                </span>
              </span>
            </RouterLink>
          </li>
        </ul>
        <p v-else class="text-sm text-ink-muted">No leaders listed.</p>
      </div>
    </div>
  </div>
</template>
