<script setup lang="ts">
import { computed } from 'vue'
import type { SeasonAverages } from '@/api/types'
import CountUp from '@/components/ui/CountUp.vue'

const props = defineProps<{ averages: SeasonAverages; career: SeasonAverages | null }>()

type Key = Exclude<keyof SeasonAverages, 'gamesPlayed'>
const TILES: { key: Key; label: string; suffix?: string }[] = [
  { key: 'points', label: 'Points' },
  { key: 'rebounds', label: 'Rebounds' },
  { key: 'assists', label: 'Assists' },
  { key: 'steals', label: 'Steals' },
  { key: 'blocks', label: 'Blocks' },
  { key: 'fgPct', label: 'FG%', suffix: '%' },
  { key: 'tpPct', label: '3P%', suffix: '%' },
  { key: 'ftPct', label: 'FT%', suffix: '%' },
  { key: 'minutes', label: 'Minutes' },
]

const tiles = computed(() =>
  TILES.map((tile) => ({
    ...tile,
    value: props.averages[tile.key],
    career: props.career ? props.career[tile.key] : null,
  })),
)
</script>

<template>
  <dl class="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9 2xl:grid-cols-5" data-testid="season-averages">
    <div
      v-for="(tile, i) in tiles"
      :key="tile.key"
      :style="{ '--i': i }"
      class="rise rounded-xl border border-line bg-surface px-3 py-2.5"
      :class="tile.key === 'points' ? 'bg-accent/10' : ''"
    >
      <dt class="text-xs text-ink-muted">{{ tile.label }}</dt>
      <dd class="mt-0.5 font-display text-3xl leading-none font-extrabold">
        <CountUp :value="tile.value" /><span v-if="tile.suffix && tile.value != null" class="text-lg text-ink-muted">{{ tile.suffix }}</span>
      </dd>
      <dd v-if="tile.career != null" class="mt-1 text-[11px] text-ink-dim tabular">Career {{ tile.career.toFixed(1) }}</dd>
    </div>
  </dl>
</template>
