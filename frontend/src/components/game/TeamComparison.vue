<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { TeamRef } from '@/api/types'
import type { ComparisonRow } from '@/lib/stats'

defineProps<{ rows: ComparisonRow[]; away: TeamRef; home: TeamRef; accents: { away: string; home: string } }>()

// Bars grow from an even split on first paint.
const ready = ref(false)
onMounted(() => requestAnimationFrame(() => (ready.value = true)))
</script>

<template>
  <div>
    <div class="mb-3 flex items-center justify-between text-sm font-semibold">
      <span class="flex items-center gap-2">
        <span class="size-2.5 rounded-full" :style="{ background: accents.away }" aria-hidden="true" />
        {{ away.abbreviation }}
      </span>
      <span class="flex items-center gap-2">
        {{ home.abbreviation }}
        <span class="size-2.5 rounded-full" :style="{ background: accents.home }" aria-hidden="true" />
      </span>
    </div>

    <ul class="space-y-3.5">
      <li
        v-for="row in rows"
        :key="row.key"
        :aria-label="`${row.label}: ${away.abbreviation} ${row.awayText}, ${home.abbreviation} ${row.homeText}`"
        data-testid="comparison-row"
      >
        <div class="flex items-baseline justify-between text-sm tabular" aria-hidden="true">
          <span :class="row.leader === 'away' ? 'font-bold text-ink' : 'text-ink-muted'">{{ row.awayText }}</span>
          <span class="eyebrow text-[11px] text-ink-dim">{{ row.label }}</span>
          <span :class="row.leader === 'home' ? 'font-bold text-ink' : 'text-ink-muted'">{{ row.homeText }}</span>
        </div>
        <div class="mt-1.5 flex h-2 gap-[2px]" aria-hidden="true">
          <div
            v-if="row.awayShare > 0"
            class="h-full basis-0 rounded-full transition-[flex-grow] duration-700 ease-out"
            :style="{ flexGrow: ready ? row.awayShare : 0.5, background: accents.away }"
          />
          <div
            v-if="row.awayShare < 1"
            class="h-full basis-0 rounded-full transition-[flex-grow] duration-700 ease-out"
            :style="{ flexGrow: ready ? 1 - row.awayShare : 0.5, background: accents.home }"
          />
        </div>
      </li>
    </ul>
  </div>
</template>
