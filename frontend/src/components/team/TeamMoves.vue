<script setup lang="ts">
import { computed } from 'vue'
import type { TeamRef } from '@/api/types'
import SectionCard from '@/components/ui/SectionCard.vue'
import { formatDay } from '@/lib/dates'
import { teamMoves } from '@/lib/news'
import { useLeagueStore } from '@/stores/league'

/** The team's trades, signings and waivers, from the league's latest moves. */
const props = defineProps<{ team: TeamRef }>()

const league = useLeagueStore()
void league.loadMoves()

const moves = computed(() => teamMoves(league.moves.data ?? [], props.team))
</script>

<template>
  <SectionCard title="Trades and signings" data-testid="team-moves">
    <template #aside>
      <RouterLink :to="{ name: 'news', query: { show: 'moves' } }" class="text-sm font-semibold text-accent hover:underline">Every team</RouterLink>
    </template>
    <div v-if="!league.moves.data && league.moves.status !== 'error'" class="space-y-2" aria-busy="true" aria-label="Loading trades and signings">
      <div v-for="n in 3" :key="n" class="skeleton h-9" />
    </div>
    <p v-else-if="!league.moves.data" class="text-sm text-ink-muted">
      Couldn't load trades and signings.
      <button type="button" class="ml-1 font-semibold text-accent" @click="league.loadMoves({ fresh: true })">Try again</button>
    </p>
    <p v-else-if="!moves.length" class="text-sm text-ink-muted">None among the league's latest 100 moves.</p>
    <ul v-else class="divide-y divide-line text-sm">
      <li v-for="(move, i) in moves" :key="i" class="flex gap-3 py-2.5 first:pt-0 last:pb-0" data-testid="team-move">
        <span class="w-[3.25rem] shrink-0 text-ink-muted">{{ formatDay(move.day, { month: 'short', day: 'numeric' }) }}</span>
        <span class="min-w-0">
          <!-- Written from the other team's side. -->
          <RouterLink v-if="move.team.id !== team.id" :to="{ name: 'team', params: { id: move.team.id } }" class="font-semibold hover:underline">{{ move.team.displayName }}:</RouterLink>
          {{ move.text }}
        </span>
      </li>
    </ul>
  </SectionCard>
</template>
