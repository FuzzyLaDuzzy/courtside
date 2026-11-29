<script setup lang="ts">
import type { RosterPlayer } from '@/api/types'
import Headshot from '@/components/ui/Headshot.vue'

defineProps<{ roster: RosterPlayer[]; accent: string }>()

const details = (p: RosterPlayer) =>
  [p.position, p.height, p.age != null ? `${p.age} yrs` : null].filter(Boolean).join(' · ')
</script>

<template>
  <p v-if="!roster.length" class="text-sm text-ink-muted">Roster not available.</p>
  <ul v-else class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3" data-testid="roster">
    <li v-for="(player, i) in roster" :key="player.id" class="rise" :style="{ '--i': i }">
      <RouterLink
        :to="{ name: 'player', params: { id: player.id } }"
        class="lift flex items-center gap-3 rounded-xl border border-line bg-surface p-3"
      >
        <Headshot :src="player.headshot" :name="player.name" :size="48" :color="accent" />
        <div class="min-w-0 flex-1">
          <div class="truncate font-semibold">{{ player.name }}</div>
          <div class="truncate text-xs text-ink-muted">{{ details(player) }}</div>
          <span
            v-if="player.injury"
            class="mt-1 inline-flex items-center gap-1 rounded-full bg-live/12 px-2 py-px text-[11px] font-semibold text-live"
          >
            <span class="size-1.5 rounded-full bg-live" aria-hidden="true" /> {{ player.injury }}
          </span>
        </div>
        <span v-if="player.jersey" class="font-display text-2xl font-extrabold text-ink-dim" :aria-label="`Number ${player.jersey}`">
          {{ player.jersey }}
        </span>
      </RouterLink>
    </li>
  </ul>
</template>
