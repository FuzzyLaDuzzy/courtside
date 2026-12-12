<script setup lang="ts">
import { computed } from 'vue'
import type { TeamInjuries, TeamRef } from '@/api/types'

/** Who's out tonight: each team's injury report, away then home. */
const props = defineProps<{
  injuries: TeamInjuries[]
  sides: { side: 'away' | 'home'; team: TeamRef; accent: string }[]
}>()

const columns = computed(() =>
  props.sides.map((s) => ({ ...s, players: props.injuries.find((t) => t.teamId === s.team.id)?.players ?? [] })),
)
</script>

<template>
  <div class="grid grid-cols-1 gap-6 sm:grid-cols-2">
    <section v-for="c in columns" :key="c.side" :aria-label="`${c.team.displayName} injuries`">
      <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span class="h-4 w-1 rounded-full" :style="{ backgroundColor: c.accent }" aria-hidden="true" />
        {{ c.team.abbreviation }}
      </h3>
      <ul v-if="c.players.length" class="space-y-2">
        <li v-for="p in c.players" :key="p.id" class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="injured-player">
          <RouterLink :to="{ name: 'player', params: { id: p.id } }" class="font-medium hover:text-accent">{{ p.name }}</RouterLink>
          <span class="inline-flex items-center gap-1 rounded-full bg-live/12 px-2 py-px text-[11px] font-semibold text-live">
            <span class="size-1.5 rounded-full bg-live" aria-hidden="true" /> {{ p.injury }}
          </span>
        </li>
      </ul>
      <p v-else class="text-sm text-ink-muted">None reported</p>
    </section>
  </div>
</template>
