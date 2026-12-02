<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'

/**
 * A tug-of-war over game time: one value that leans toward one team or the other
 * (win probability, scoring margin). The area between the line and the middle is
 * shaded in the colour of whoever is ahead.
 */
export interface TugPoint {
  /** Seconds of game time. */
  t: number
  v: number
}

const props = withDefaults(
  defineProps<{
    points: TugPoint[]
    min: number
    max: number
    mid: number
    /** Periods to draw (4, or more with overtime). */
    periods: number
    topColor: string
    bottomColor: string
    topLabel: string
    bottomLabel: string
    /** Accessible one-line summary. */
    label: string
    height?: number
    /** Hold each value until the next point (scores), instead of joining them. */
    step?: boolean
    /** Stretches of game time to shade (scoring runs), in seconds. */
    bands?: { from: number; to: number; color: string }[]
  }>(),
  { height: 200, step: false, bands: () => [] },
)
defineSlots<{ tooltip(props: { point: TugPoint; index: number }): unknown }>()

const QUARTER = 720
const OVERTIME = 300
const periodStart = (period: number) => Math.min(period - 1, 4) * QUARTER + Math.max(period - 5, 0) * OVERTIME
const length = computed(() => periodStart(Math.max(4, props.periods) + 1))

const M = { top: 14, right: 12, bottom: 22, left: 12 }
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

const innerW = computed(() => width.value - M.left - M.right)
const innerH = computed(() => props.height - M.top - M.bottom)
const x = (t: number) => M.left + (Math.min(t, length.value) / length.value) * innerW.value
const y = (v: number) => M.top + ((props.max - Math.min(props.max, Math.max(props.min, v))) / (props.max - props.min)) * innerH.value
const midY = computed(() => y(props.mid))

const linePath = computed(() => {
  const pts = props.points
  if (!pts.length) return ''
  let d = `M${x(pts[0]!.t).toFixed(1)},${y(pts[0]!.v).toFixed(1)}`
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!
    if (props.step) d += `H${x(p.t).toFixed(1)}`
    d += `${props.step ? 'V' : `L${x(p.t).toFixed(1)},`}${y(p.v).toFixed(1)}`
  }
  return d
})
const areaPath = computed(() => {
  const pts = props.points
  if (!pts.length) return ''
  return `M${x(pts[0]!.t).toFixed(1)},${midY.value.toFixed(1)}L${linePath.value.slice(1)}V${midY.value.toFixed(1)}Z`
})

const gridlines = computed(() =>
  Array.from({ length: Math.max(4, props.periods) + 1 }, (_, i) => ({ period: i + 1, x: x(periodStart(i + 1)) })),
)
const periodLabels = computed(() =>
  Array.from({ length: Math.max(4, props.periods) }, (_, i) => {
    const period = i + 1
    const start = x(periodStart(period))
    const end = x(periodStart(period + 1))
    const text = period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `${period - 4}OT`
    return { period, x: (start + end) / 2, text }
  }),
)

// ---------------------------------------------------------------- interaction

const active = ref<number | null>(null)
const activePoint = computed(() => (active.value == null ? null : (props.points[active.value] ?? null)))

function nearest(t: number): number {
  const pts = props.points
  let lo = 0
  let hi = pts.length - 1
  while (lo < hi) {
    const midIndex = (lo + hi + 1) >> 1
    if (pts[midIndex]!.t <= t) lo = midIndex
    else hi = midIndex - 1
  }
  return lo
}
function onMove(event: PointerEvent) {
  if (!props.points.length) return
  const rect = (event.currentTarget as SVGRectElement).getBoundingClientRect()
  const t = ((event.clientX - rect.left) / rect.width) * length.value
  active.value = t > props.points.at(-1)!.t + 60 ? null : nearest(t)
}
function onKey(event: KeyboardEvent) {
  const n = props.points.length
  if (!n) return
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    const step = (event.key === 'ArrowRight' ? 1 : -1) * Math.max(1, Math.round(n / 40))
    active.value = active.value == null ? n - 1 : Math.min(n - 1, Math.max(0, active.value + step))
  } else if (event.key === 'Escape') {
    active.value = null
  }
}
const tooltipLeft = computed(() => (activePoint.value ? Math.min(Math.max(x(activePoint.value.t), 90), width.value - 90) : 0))
const clipId = `tug-${useId()}`
const last = computed(() => props.points.at(-1) ?? null)
</script>

<template>
  <div
    ref="root"
    class="relative outline-none"
    tabindex="0"
    role="img"
    :aria-label="label"
    @keydown="onKey"
    @blur="active = null"
  >
    <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" class="block overflow-visible" aria-hidden="true">
      <defs>
        <clipPath :id="`${clipId}-top`"><rect :x="0" :y="0" :width="width" :height="midY" /></clipPath>
        <clipPath :id="`${clipId}-bottom`"><rect :x="0" :y="midY" :width="width" :height="height - midY" /></clipPath>
      </defs>

      <!-- period gridlines -->
      <line
        v-for="g in gridlines"
        :key="g.period"
        :x1="g.x"
        :x2="g.x"
        :y1="M.top"
        :y2="M.top + innerH"
        class="stroke-line"
        stroke-width="1"
      />
      <text v-for="p in periodLabels" :key="p.period" :x="p.x" :y="height - 6" text-anchor="middle" class="fill-ink-dim text-[10px]">
        {{ p.text }}
      </text>

      <!-- scoring runs, behind everything else -->
      <rect
        v-for="(b, i) in bands"
        :key="`band-${i}`"
        :x="x(b.from)"
        :y="M.top"
        :width="Math.max(3, x(b.to) - x(b.from))"
        :height="innerH"
        :fill="b.color"
        fill-opacity="0.13"
        data-testid="chart-band"
      />

      <!-- shading: whoever is ahead -->
      <path :d="areaPath" :fill="topColor" fill-opacity="0.32" :clip-path="`url(#${clipId}-top)`" />
      <path :d="areaPath" :fill="bottomColor" fill-opacity="0.32" :clip-path="`url(#${clipId}-bottom)`" />

      <!-- the middle: even -->
      <line :x1="M.left" :x2="width - M.right" :y1="midY" :y2="midY" class="stroke-line-strong" stroke-width="1" stroke-dasharray="3 3" />

      <path :d="linePath" fill="none" class="stroke-ink" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <circle v-if="last && active == null" :cx="x(last.t)" :cy="y(last.v)" r="4" class="fill-ink stroke-canvas-raised" stroke-width="2" />

      <!-- which side is which: direct labels, ink text, team-coloured key -->
      <g class="text-[11px] font-semibold">
        <rect :x="M.left + 4" :y="M.top + 4" width="8" height="8" rx="2" :fill="topColor" />
        <text :x="M.left + 16" :y="M.top + 8" dy="0.32em" class="fill-ink">{{ topLabel }}</text>
        <rect :x="M.left + 4" :y="M.top + innerH - 12" width="8" height="8" rx="2" :fill="bottomColor" />
        <text :x="M.left + 16" :y="M.top + innerH - 8" dy="0.32em" class="fill-ink">{{ bottomLabel }}</text>
      </g>

      <!-- crosshair -->
      <g v-if="activePoint">
        <line :x1="x(activePoint.t)" :x2="x(activePoint.t)" :y1="M.top" :y2="M.top + innerH" class="stroke-ink-muted" stroke-width="1" />
        <circle :cx="x(activePoint.t)" :cy="y(activePoint.v)" r="4.5" class="fill-ink stroke-canvas-raised" stroke-width="2" />
      </g>

      <rect
        :x="M.left"
        :y="M.top"
        :width="innerW"
        :height="innerH"
        fill="transparent"
        @pointermove="onMove"
        @pointerdown="onMove"
        @pointerleave="active = null"
      />
    </svg>

    <div
      v-if="activePoint"
      class="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-line-strong bg-canvas-raised px-3 py-2 text-xs whitespace-nowrap shadow-lg"
      :style="{ left: `${tooltipLeft}px` }"
      role="status"
    >
      <slot name="tooltip" :point="activePoint" :index="active!" />
    </div>
  </div>
</template>
