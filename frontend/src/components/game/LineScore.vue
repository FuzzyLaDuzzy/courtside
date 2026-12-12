<script setup lang="ts">
import { computed } from 'vue'
import type { GameSummary } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { periodLabel } from '@/lib/gameStatus'

const props = defineProps<{ game: GameSummary }>()

const sides = computed(() => [props.game.away, props.game.home] as const)
const periods = computed(() => {
  const played = Math.max(props.game.away.linescores.length, props.game.home.linescores.length)
  const count = Math.max(4, played)
  return Array.from({ length: count }, (_, i) => ({
    index: i,
    label: i < 4 ? String(i + 1) : periodLabel(i + 1),
  }))
})
const isFinal = computed(() => props.game.status.state === 'post')
</script>

<template>
  <div class="scroll-fade-x overflow-x-auto">
    <table class="w-full text-sm tabular">
      <caption class="sr-only">Score by quarter</caption>
      <thead>
        <tr class="text-[11px] font-semibold text-ink-dim uppercase">
          <th scope="col" class="pb-2 text-left font-semibold">Team</th>
          <th v-for="p in periods" :key="p.index" scope="col" class="px-1.5 pb-2 text-center font-semibold">
            {{ p.label }}
          </th>
          <th scope="col" class="pb-2 pl-2 text-right font-semibold">T</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="side in sides" :key="side.homeAway" class="border-t border-line">
          <th scope="row" class="py-2.5 text-left font-normal">
            <span class="flex items-center gap-2">
              <TeamLogo :team="side.team" :size="22" />
              <span class="font-display text-base font-bold">{{ side.team.abbreviation }}</span>
            </span>
          </th>
          <td v-for="p in periods" :key="p.index" class="px-1.5 text-center text-ink-muted">
            {{ side.linescores[p.index] ?? '–' }}
          </td>
          <td
            class="pl-2 text-right font-display text-xl font-extrabold"
            :class="isFinal && side.winner === false ? 'text-ink-muted' : 'text-ink'"
          >
            {{ side.score ?? '–' }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
