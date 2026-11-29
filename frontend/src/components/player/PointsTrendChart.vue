<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import type { PlayerGame } from '@/api/types'
import { LEAGUE_TZ } from '@/lib/dates'
import { mean, pointsTrend, type TrendPoint } from '@/lib/stats'

const props = withDefaults(defineProps<{ games: PlayerGame[]; seasonAverage?: number | null; window?: number }>(), {
  seasonAverage: null,
  window: 5,
})

// --------------------------------------------------------------------- layout

const HEIGHT = 220
const M = { top: 22, right: 10, bottom: 26, left: 30 }
const BAR_MAX = 24
const RADIUS = 4

const root = ref<HTMLDivElement | null>(null)
const width = ref(640)
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!root.value) return
  width.value = root.value.clientWidth || width.value
  observer = new ResizeObserver(([entry]) => {
    if (entry) width.value = Math.max(240, Math.round(entry.contentRect.width))
  })
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

const points = computed(() => pointsTrend(props.games, props.window))
const average = computed(() => props.seasonAverage ?? mean(points.value.map((p) => p.points)))

const innerW = computed(() => width.value - M.left - M.right)
const innerH = HEIGHT - M.top - M.bottom
const maxY = computed(() => {
  const top = Math.max(10, ...points.value.map((p) => p.points), average.value ?? 0)
  return Math.ceil(top / 10) * 10
})
const ticks = computed(() => Array.from({ length: maxY.value / 10 + 1 }, (_, i) => i * 10).filter((t, _, all) => all.length <= 6 || t % 20 === 0))
const y = (value: number) => M.top + innerH - (value / maxY.value) * innerH
const slot = computed(() => innerW.value / Math.max(1, points.value.length))
const barW = computed(() => Math.max(2, Math.min(BAR_MAX, slot.value * 0.68)))
const cx = (i: number) => M.left + slot.value * i + slot.value / 2

function barPath(i: number, value: number): string {
  const w = barW.value
  const x = cx(i) - w / 2
  const top = y(value)
  const h = M.top + innerH - top
  if (h <= 0) return ''
  const r = Math.min(RADIUS, w / 2, h)
  const base = M.top + innerH
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`
}

const rollingPath = computed(() => {
  const segments = points.value
    .map((p, i) => (p.rolling == null ? null : `${cx(i).toFixed(1)},${y(p.rolling).toFixed(1)}`))
    .filter(Boolean)
  return segments.length > 1 ? `M${segments.join('L')}` : ''
})
const lastRolling = computed(() => {
  for (let i = points.value.length - 1; i >= 0; i--) {
    const p = points.value[i]!
    if (p.rolling != null) return { i, value: p.rolling }
  }
  return null
})
const high = computed(() => {
  let best = -1
  points.value.forEach((p, i) => {
    if (best < 0 || p.points > points.value[best]!.points) best = i
  })
  return best
})

const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: LEAGUE_TZ })
const fmtDate = (p: TrendPoint) => (p.date ? dateFmt.format(new Date(p.date)) : '')
const xLabels = computed(() => {
  const n = points.value.length
  const idx = n <= 2 ? [...Array(n).keys()] : [0, Math.floor((n - 1) / 2), n - 1]
  return [...new Set(idx)].map((i) => ({ i, text: fmtDate(points.value[i]!) }))
})

// ---------------------------------------------------------------- interaction

const active = ref<number | null>(null)
const activePoint = computed(() => (active.value == null ? null : (points.value[active.value] ?? null)))
const tooltipLeft = computed(() => {
  if (active.value == null) return 0
  return Math.min(Math.max(cx(active.value), 70), width.value - 70)
})

function onKey(event: KeyboardEvent) {
  const n = points.value.length
  if (!n) return
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    const step = event.key === 'ArrowRight' ? 1 : -1
    active.value = active.value == null ? (step > 0 ? 0 : n - 1) : Math.min(n - 1, Math.max(0, active.value + step))
  } else if (event.key === 'Escape') {
    active.value = null
  }
}

const tableId = `trend-table-${useId()}`
const summary = computed(() => {
  const n = points.value.length
  if (!n) return 'No games yet'
  const hi = points.value[high.value]!
  return `Points in ${n} games this season. High ${hi.points} against ${hi.opponent}. ${props.window}-game average now ${lastRolling.value?.value.toFixed(1) ?? 'n/a'}.`
})
</script>

<template>
  <div>
    <!-- legend: two series + the reference rule -->
    <ul class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
      <li class="flex items-center gap-1.5">
        <span class="h-3 w-2.5 rounded-t-[3px] bg-series-1" aria-hidden="true" /> Points
      </li>
      <li class="flex items-center gap-1.5">
        <span class="h-0.5 w-4 rounded-full bg-series-2" aria-hidden="true" /> {{ window }}-game average
      </li>
      <li v-if="average != null" class="flex items-center gap-1.5">
        <span class="h-px w-4 bg-ink-muted" aria-hidden="true" /> Season average {{ average.toFixed(1) }}
      </li>
    </ul>

    <p v-if="points.length < 2" class="py-10 text-center text-sm text-ink-muted">Not enough games yet for a trend.</p>

    <div
      v-else
      ref="root"
      class="relative outline-none"
      tabindex="0"
      role="group"
      :aria-label="summary"
      :aria-describedby="tableId"
      data-testid="points-chart"
      @keydown="onKey"
      @blur="active = null"
    >
      <svg :width="width" :height="HEIGHT" :viewBox="`0 0 ${width} ${HEIGHT}`" class="block overflow-visible" aria-hidden="true">
        <!-- grid + y ticks -->
        <g class="text-ink-dim">
          <template v-for="t in ticks" :key="t">
            <line :x1="M.left" :x2="width - M.right" :y1="y(t)" :y2="y(t)" class="stroke-line" stroke-width="1" />
            <text :x="M.left - 6" :y="y(t)" dy="0.32em" text-anchor="end" class="fill-current text-[10px] tabular">{{ t }}</text>
          </template>
        </g>

        <!-- bars -->
        <g>
          <path
            v-for="(p, i) in points"
            :key="p.id"
            :d="barPath(i, p.points)"
            :style="{ '--i': i }"
            class="bar-grow fill-series-1 transition-opacity duration-150"
            :opacity="active == null || active === i ? 1 : 0.45"
          />
        </g>

        <!-- season average reference rule -->
        <g v-if="average != null">
          <line :x1="M.left" :x2="width - M.right" :y1="y(average)" :y2="y(average)" class="stroke-ink-muted" stroke-width="1" />
        </g>

        <!-- rolling average line + end dot -->
        <path
          v-if="rollingPath"
          :d="rollingPath"
          pathLength="1"
          fill="none"
          class="line-draw stroke-series-2"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
        />
        <circle
          v-if="lastRolling"
          :cx="cx(lastRolling.i)"
          :cy="y(lastRolling.value)"
          r="4"
          class="pop-in fill-series-2 stroke-canvas-raised"
          stroke-width="2"
        />

        <!-- selective direct label: season high -->
        <text
          v-if="high >= 0"
          :x="cx(high)"
          :y="y(points[high]!.points) - 6"
          text-anchor="middle"
          class="fill-ink text-[11px] font-semibold tabular"
        >
          {{ points[high]!.points }}
        </text>

        <!-- x labels -->
        <text
          v-for="label in xLabels"
          :key="label.i"
          :x="cx(label.i)"
          :y="HEIGHT - 6"
          :text-anchor="label.i === 0 ? 'start' : label.i === points.length - 1 ? 'end' : 'middle'"
          class="fill-ink-dim text-[10px]"
        >
          {{ label.text }}
        </text>

        <!-- hit targets: full slot width and plot height, bigger than the bar -->
        <rect
          v-for="(p, i) in points"
          :key="`hit-${p.id}`"
          :x="M.left + slot * i"
          :y="M.top"
          :width="slot"
          :height="innerH"
          fill="transparent"
          @pointerenter="active = i"
          @pointerleave="active = null"
        />
      </svg>

      <div
        v-if="activePoint"
        class="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-line-strong bg-canvas-raised px-3 py-2 text-xs shadow-lg"
        :style="{ left: `${tooltipLeft}px` }"
        role="status"
      >
        <div class="font-display text-xl leading-none font-extrabold">{{ activePoint.points }} PTS</div>
        <div class="mt-1 text-ink-muted">
          {{ fmtDate(activePoint) }} · {{ activePoint.home === false ? '@' : 'vs' }} {{ activePoint.opponent }}
          <template v-if="activePoint.result"> · {{ activePoint.result }}</template>
        </div>
        <div v-if="activePoint.rolling != null" class="mt-1 flex items-center gap-1.5 text-ink-muted">
          <span class="h-0.5 w-3 rounded-full bg-series-2" aria-hidden="true" />
          <span class="font-semibold text-ink tabular">{{ activePoint.rolling.toFixed(1) }}</span> {{ window }}-game avg
        </div>
      </div>
    </div>

    <details class="mt-3 text-xs text-ink-muted">
      <summary class="cursor-pointer select-none hover:text-ink">Show as table</summary>
      <div class="mt-2 max-h-64 overflow-y-auto">
        <table :id="tableId" class="w-full tabular">
          <thead>
            <tr class="text-left text-ink-dim">
              <th class="py-1 font-semibold">Date</th>
              <th class="py-1 font-semibold">Opponent</th>
              <th class="py-1 text-right font-semibold">PTS</th>
              <th class="py-1 text-right font-semibold">{{ window }}-game avg</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in [...points].reverse()" :key="p.id" class="border-t border-line">
              <td class="py-1">{{ fmtDate(p) }}</td>
              <td class="py-1">{{ p.home === false ? '@' : 'vs' }} {{ p.opponent }}</td>
              <td class="py-1 text-right font-semibold text-ink">{{ p.points }}</td>
              <td class="py-1 text-right">{{ p.rolling?.toFixed(1) ?? '–' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>
