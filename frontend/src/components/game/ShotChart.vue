<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Shot, TeamRef } from '@/api/types'
import ShotCourt from '@/components/game/ShotCourt.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { periodLabel } from '@/lib/shots'

/** Both teams' shot charts: side by side when there's room, one at a time on phones. */
const props = defineProps<{ shots: Shot[]; sides: { side: 'away' | 'home'; team: TeamRef; accent: string }[] }>()

const twoUp = useMediaQuery('(min-width: 768px)')

const period = ref('all')
const periodOptions = computed(() => {
  const last = Math.max(4, ...props.shots.map((s) => s.period))
  return [
    { value: 'all', label: 'All' },
    ...Array.from({ length: last }, (_, i) => ({ value: String(i + 1), label: periodLabel(i + 1) })),
  ]
})
const periodNumber = computed(() => (period.value === 'all' ? null : Number(period.value)))

const side = ref<'away' | 'home'>('away')
const sideOptions = computed(() => props.sides.map((s) => ({ value: s.side, label: s.team.abbreviation })))
const shown = computed(() => (twoUp.value ? props.sides : props.sides.filter((s) => s.side === side.value)))
const shotsFor = (teamId: string) => props.shots.filter((s) => s.teamId === teamId)
</script>

<template>
  <div>
    <div class="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
      <SegmentedControl v-model="period" :options="periodOptions" label="Shot chart quarter" data-testid="shot-period" />
      <SegmentedControl v-if="!twoUp" v-model="side" :options="sideOptions" label="Shot chart team" />
      <ul class="flex items-center gap-4 text-xs text-ink-muted" aria-label="Legend">
        <li class="flex items-center gap-1.5">
          <svg viewBox="0 0 12 12" class="size-3" aria-hidden="true"><circle cx="6" cy="6" r="5" class="fill-ink-muted" /></svg>
          Made
        </li>
        <li class="flex items-center gap-1.5">
          <svg viewBox="0 0 12 12" class="size-3" aria-hidden="true">
            <circle cx="6" cy="6" r="4" fill="none" class="stroke-ink-muted" stroke-width="2" />
          </svg>
          Missed
        </li>
      </ul>
    </div>
    <div class="grid grid-cols-1 gap-8 md:grid-cols-2">
      <ShotCourt
        v-for="s in shown"
        :key="s.side"
        :team="s.team"
        :accent="s.accent"
        :shots="shotsFor(s.team.id)"
        :period="periodNumber"
      />
    </div>
  </div>
</template>
