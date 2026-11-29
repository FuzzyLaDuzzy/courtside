<script setup lang="ts">
import { computed, ref } from 'vue'

/** How often each final margin came up across many simulated games. */
const props = defineProps<{ margins: number[]; awayLabel: string; homeLabel: string; awayColor: string; homeColor: string }>()

const WIDTH = 5
const LIMIT = 40 // margins beyond this pile into the end bins

const bins = computed(() => {
  const edges = Array.from({ length: (2 * LIMIT) / WIDTH }, (_, i) => -LIMIT + i * WIDTH)
  const counts = new Array<number>(edges.length).fill(0)
  for (const margin of props.margins) {
    const clamped = Math.min(LIMIT - 1, Math.max(-LIMIT, margin))
    counts[Math.floor((clamped + LIMIT) / WIDTH)]!++
  }
  const total = Math.max(1, props.margins.length)
  return edges.map((start, i) => {
    const home = start >= 0
    const low = home ? Math.max(start, 1) : Math.abs(start + WIDTH - 1)
    const high = home ? start + WIDTH - 1 : Math.abs(start)
    const open = i === 0 || i === edges.length - 1
    const range = open ? `${Math.min(low, high)}+` : `${Math.min(low, high)}–${Math.max(low, high)}`
    return { start, share: counts[i]! / total, home, label: `${home ? props.homeLabel : props.awayLabel} by ${range}` }
  })
})
const tallest = computed(() => Math.max(...bins.value.map((b) => b.share), 0.0001))
const active = ref<number | null>(null)
const summary = computed(() => {
  const homeWins = props.margins.filter((m) => m > 0).length / Math.max(1, props.margins.length)
  return `Final margins across ${props.margins.length} games: ${props.homeLabel} won ${Math.round(homeWins * 100)}%.`
})
</script>

<template>
  <div role="img" :aria-label="summary" data-testid="margin-histogram">
    <div class="relative flex h-32 items-end gap-0.5">
      <div
        v-for="(bin, i) in bins"
        :key="bin.start"
        class="relative flex h-full flex-1 items-end"
        @pointerenter="active = i"
        @pointerleave="active = null"
      >
        <span
          class="block w-full rounded-t-[4px] transition-opacity"
          :style="{ height: `${(bin.share / tallest) * 100}%`, background: bin.home ? homeColor : awayColor, opacity: active == null || active === i ? 1 : 0.5 }"
        />
      </div>
      <span class="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-line-strong" aria-hidden="true" />
      <div
        v-if="active != null"
        class="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line-strong bg-canvas-raised px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg"
        role="status"
      >
        <b>{{ bins[active]!.label }}</b> · {{ Math.round(bins[active]!.share * 1000) / 10 }}% of games
      </div>
    </div>
    <div class="mt-1.5 flex justify-between text-[11px] text-ink-muted">
      <span>← {{ awayLabel }} wins</span>
      <span>{{ homeLabel }} wins →</span>
    </div>
  </div>
</template>
