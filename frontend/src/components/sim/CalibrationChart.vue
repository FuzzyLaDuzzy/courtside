<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import type { CalibrationBin } from '@/api/types'

/** Predicted chance for the favourite (x) against how often it won (y); the diagonal is perfect. */
const props = defineProps<{ bins: CalibrationBin[] }>()

const HEIGHT = 280
const M = { top: 16, right: 16, bottom: 40, left: 46 }
const X = [0.5, 1] as const
const Y = [0.4, 1] as const

const root = ref<HTMLDivElement | null>(null)
const width = ref(560)
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!root.value) return
  width.value = root.value.clientWidth || width.value
  observer = new ResizeObserver(([entry]) => {
    if (entry) width.value = Math.max(260, Math.round(entry.contentRect.width))
  })
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

const innerW = computed(() => width.value - M.left - M.right)
const innerH = HEIGHT - M.top - M.bottom
const x = (v: number) => M.left + ((v - X[0]) / (X[1] - X[0])) * innerW.value
const y = (v: number) => M.top + innerH - ((Math.max(Y[0], Math.min(Y[1], v)) - Y[0]) / (Y[1] - Y[0])) * innerH
const xTicks = [0.5, 0.6, 0.7, 0.8, 0.9, 1]
const yTicks = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]
const pct = (v: number) => `${Math.round(v * 100)}%`

const most = computed(() => Math.max(1, ...props.bins.map((b) => b.games)))
const radius = (games: number) => 4 + 6 * Math.sqrt(games / most.value)
const path = computed(() => props.bins.map((b, i) => `${i ? 'L' : 'M'}${x(b.predicted).toFixed(1)},${y(b.actual).toFixed(1)}`).join(''))

const active = ref<number | null>(null)
const activeBin = computed(() => (active.value == null ? null : (props.bins[active.value] ?? null)))
function onMove(event: PointerEvent) {
  const rect = (event.currentTarget as SVGRectElement).getBoundingClientRect()
  const value = X[0] + ((event.clientX - rect.left) / rect.width) * (X[1] - X[0])
  let best = 0
  props.bins.forEach((b, i) => {
    if (Math.abs(b.predicted - value) < Math.abs(props.bins[best]!.predicted - value)) best = i
  })
  active.value = best
}
const tooltipLeft = computed(() => (activeBin.value ? Math.min(Math.max(x(activeBin.value.predicted), 110), width.value - 110) : 0))
const tableId = `calibration-${useId()}`
</script>

<template>
  <div>
    <ul class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
      <li class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-accent" aria-hidden="true" /> Favourites, grouped by the chance they were given (bigger dot, more games)</li>
      <li class="flex items-center gap-1.5"><span class="h-px w-4 border-t border-dashed border-ink-muted" aria-hidden="true" /> Perfect calibration</li>
    </ul>
    <div
      ref="root"
      class="relative outline-none"
      role="img"
      tabindex="0"
      :aria-describedby="tableId"
      aria-label="Calibration: the chance the model gave each favourite against how often favourites won"
      data-testid="calibration-chart"
      @blur="active = null"
    >
      <svg :width="width" :height="HEIGHT" :viewBox="`0 0 ${width} ${HEIGHT}`" class="block overflow-visible" aria-hidden="true">
        <g>
          <line v-for="t in yTicks" :key="`y${t}`" :x1="M.left" :x2="width - M.right" :y1="y(t)" :y2="y(t)" class="stroke-line" stroke-width="1" />
          <text v-for="t in yTicks" :key="`yl${t}`" :x="M.left - 8" :y="y(t)" dy="0.32em" text-anchor="end" class="fill-ink-dim text-[10px] tabular">
            {{ pct(t) }}
          </text>
          <text v-for="t in xTicks" :key="`xl${t}`" :x="x(t)" :y="HEIGHT - 22" text-anchor="middle" class="fill-ink-dim text-[10px] tabular">
            {{ pct(t) }}
          </text>
          <text :x="M.left + innerW / 2" :y="HEIGHT - 4" text-anchor="middle" class="fill-ink-muted text-[11px]">Chance the model gave the favourite</text>
          <text :transform="`translate(12 ${M.top + innerH / 2}) rotate(-90)`" text-anchor="middle" class="fill-ink-muted text-[11px]">
            Favourite won
          </text>
        </g>
        <line :x1="x(0.5)" :y1="y(0.5)" :x2="x(1)" :y2="y(1)" class="stroke-ink-muted" stroke-width="1" stroke-dasharray="4 4" />
        <path :d="path" fill="none" class="stroke-accent" stroke-width="2" stroke-linejoin="round" />
        <circle
          v-for="(b, i) in bins"
          :key="b.low"
          :cx="x(b.predicted)"
          :cy="y(b.actual)"
          :r="radius(b.games)"
          class="fill-accent stroke-canvas-raised"
          stroke-width="2"
          :opacity="b.games < 10 ? 0.4 : active == null || active === i ? 1 : 0.55"
        />
        <rect :x="M.left" :y="M.top" :width="innerW" :height="innerH" fill="transparent" @pointermove="onMove" @pointerdown="onMove" @pointerleave="active = null" />
      </svg>
      <div
        v-if="activeBin"
        class="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-line-strong bg-canvas-raised px-3 py-2 text-xs whitespace-nowrap shadow-lg"
        :style="{ left: `${tooltipLeft}px` }"
        role="status"
      >
        <div class="font-semibold">Favourites given {{ pct(activeBin.low) }}–{{ pct(activeBin.high) }}</div>
        <div class="mt-1 text-ink-muted">
          Won <b class="text-ink">{{ pct(activeBin.actual) }}</b> of {{ activeBin.games }} games (average call {{ pct(activeBin.predicted) }})
        </div>
      </div>
    </div>
    <details class="mt-3 text-xs text-ink-muted">
      <summary class="cursor-pointer select-none hover:text-ink">Show as table</summary>
      <table :id="tableId" class="mt-2 w-full tabular">
        <thead>
          <tr class="text-left text-ink-dim">
            <th class="py-1 font-semibold">Chance given</th>
            <th class="py-1 text-right font-semibold">Average call</th>
            <th class="py-1 text-right font-semibold">Favourite won</th>
            <th class="py-1 text-right font-semibold">Games</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="b in bins" :key="b.low" class="border-t border-line">
            <td class="py-1">{{ pct(b.low) }}–{{ pct(b.high) }}</td>
            <td class="py-1 text-right">{{ pct(b.predicted) }}</td>
            <td class="py-1 text-right font-semibold text-ink">{{ pct(b.actual) }}</td>
            <td class="py-1 text-right">{{ b.games }}</td>
          </tr>
        </tbody>
      </table>
    </details>
  </div>
</template>
