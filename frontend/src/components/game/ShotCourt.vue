<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { Shot, TeamRef } from '@/api/types'
import TeamLogo from '@/components/ui/TeamLogo.vue'
import { CORNER_THREE_DEPTH, COURT, distance, periodLabel, shooters, zoneSplits } from '@/lib/shots'

/**
 * One team's shots on a half court drawn to scale (feet): made shots are filled dots, misses are
 * rings, so the difference never depends on colour. Hover or tap a shot for the play.
 */
const props = defineProps<{ team: TeamRef; accent: string; shots: Shot[]; period: number | null }>()

const player = ref('')
const players = computed(() => shooters(props.shots))
const visible = computed(() =>
  props.shots.filter((s) => (props.period === null || s.period === props.period) && (!player.value || s.playerId === player.value)),
)
const made = computed(() => visible.value.filter((s) => s.made).length)
const pct = (m: number, a: number) => (a ? `${Math.round((m / a) * 100)}%` : '–')
const zones = computed(() => zoneSplits(visible.value))

// ---------------------------------------------------------------- the court

const { width: W, depth: D, basket, lane, freeThrowRadius: ft, restrictedRadius: ra, threeCorner, threeArc } = COURT
const threeLeft = basket.x - threeCorner
const threeRight = basket.x + threeCorner
const lines = [
  // three-point line: straight in the corners, then the arc
  `M${threeLeft},0 L${threeLeft},${CORNER_THREE_DEPTH} A${threeArc},${threeArc} 0 0 0 ${threeRight},${CORNER_THREE_DEPTH} L${threeRight},0`,
  // restricted area
  `M${basket.x - ra},${COURT.backboardY} L${basket.x - ra},${basket.y} A${ra},${ra} 0 0 0 ${basket.x + ra},${basket.y} L${basket.x + ra},${COURT.backboardY}`,
  // free-throw circle, the half outside the lane
  `M${basket.x - ft},${lane.depth} A${ft},${ft} 0 0 0 ${basket.x + ft},${lane.depth}`,
  // centre circle at half court
  `M${basket.x - ft},${D} A${ft},${ft} 0 0 1 ${basket.x + ft},${D}`,
]
const dashed = `M${basket.x - ft},${lane.depth} A${ft},${ft} 0 0 1 ${basket.x + ft},${lane.depth}`

// ------------------------------------------------------------------ tooltip

const svg = ref<SVGSVGElement | null>(null)
const active = ref<Shot | null>(null)

function pick(event: PointerEvent) {
  const box = svg.value?.getBoundingClientRect()
  if (!box?.width) return
  const x = ((event.clientX - box.left) / box.width) * W
  const y = ((event.clientY - box.top) / box.height) * D
  let best: Shot | null = null
  let nearest = 2.5 // feet
  for (const shot of visible.value) {
    const d = Math.hypot(shot.x - x, shot.y - y)
    if (d < nearest) {
      best = shot
      nearest = d
    }
  }
  active.value = best
}

const tip = computed(() => {
  const shot = active.value
  if (!shot) return null
  return {
    shot,
    left: `${Math.min(Math.max((shot.x / W) * 100, 18), 82)}%`,
    top: `${(shot.y / D) * 100}%`,
    below: shot.y < 12,
    result: `${shot.made ? 'Made' : 'Missed'} ${shot.points === 3 ? '3' : '2'} · ${Math.round(distance(shot))} ft`,
  }
})

const tableId = `shots-${useId()}`
const summary = computed(
  () => `${props.team.displayName} shot chart: ${made.value} of ${visible.value.length} made${player.value ? ` by ${players.value.find((p) => p.id === player.value)?.name}` : ''}`,
)
</script>

<template>
  <section class="min-w-0" :aria-label="`${team.displayName} shots`" data-testid="shot-court">
    <header class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex items-center gap-2.5">
        <TeamLogo :team="team" :size="28" :morph="false" />
        <span class="font-display text-lg font-bold tracking-tight uppercase">{{ team.abbreviation }}</span>
        <span class="text-sm text-ink-muted tabular" data-testid="shot-total">
          {{ made }}/{{ visible.length }} <span class="text-ink-dim">· {{ pct(made, visible.length) }}</span>
        </span>
      </div>
      <select
        v-model="player"
        class="max-w-[12rem] rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink"
        :aria-label="`${team.displayName} player`"
        data-testid="shot-player"
      >
        <option value="">All players</option>
        <option v-for="p in players" :key="p.id" :value="p.id">{{ p.name }} ({{ p.attempts }})</option>
      </select>
    </header>

    <div class="relative" @pointerleave="active = null">
      <svg
        ref="svg"
        :viewBox="`0 0 ${W} ${D}`"
        class="block h-auto w-full touch-pan-y select-none"
        role="img"
        :aria-label="summary"
        :aria-describedby="tableId"
        @pointermove="pick"
        @pointerdown="pick"
      >
        <!-- the floor -->
        <rect x="0" y="0" :width="W" :height="D" rx="0.6" class="fill-surface" />
        <rect :x="lane.left" y="0" :width="lane.right - lane.left" :height="lane.depth" :fill="accent" fill-opacity="0.08" />
        <g fill="none" class="stroke-line-strong" stroke-width="1.5" vector-effect="non-scaling-stroke">
          <rect x="0" y="0" :width="W" :height="D" rx="0.6" vector-effect="non-scaling-stroke" />
          <rect :x="lane.left" y="0" :width="lane.right - lane.left" :height="lane.depth" vector-effect="non-scaling-stroke" />
          <path v-for="(d, i) in lines" :key="i" :d="d" vector-effect="non-scaling-stroke" />
          <path :d="dashed" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" />
          <line :x1="basket.x - 3" :x2="basket.x + 3" :y1="COURT.backboardY" :y2="COURT.backboardY" vector-effect="non-scaling-stroke" />
          <circle :cx="basket.x" :cy="basket.y" :r="COURT.rimRadius" vector-effect="non-scaling-stroke" />
        </g>

        <!-- the shots: misses first, so made shots sit on top -->
        <g>
          <template v-for="(shot, i) in visible" :key="shot.id">
            <circle
              v-if="!shot.made"
              class="shot-mark"
              :style="{ animationDelay: `${Math.min(i * 5, 450)}ms` }"
              :cx="shot.x"
              :cy="shot.y"
              r="0.62"
              fill="none"
              :stroke="accent"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
              data-testid="shot-miss"
            />
          </template>
          <template v-for="(shot, i) in visible" :key="shot.id">
            <circle
              v-if="shot.made"
              class="shot-mark stroke-canvas-raised"
              :style="{ animationDelay: `${Math.min(i * 5, 450)}ms` }"
              :cx="shot.x"
              :cy="shot.y"
              r="0.85"
              :fill="accent"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
              data-testid="shot-make"
            />
          </template>
          <circle
            v-if="active"
            :cx="active.x"
            :cy="active.y"
            r="1.5"
            fill="none"
            class="stroke-ink"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
          />
        </g>
      </svg>

      <div
        v-if="tip"
        class="pointer-events-none absolute z-10 w-max max-w-[15rem] -translate-x-1/2 rounded-xl border border-line-strong bg-canvas-raised px-3 py-2 text-xs shadow-lg"
        :class="tip.below ? 'translate-y-4' : '-translate-y-[calc(100%+1rem)]'"
        :style="{ left: tip.left, top: tip.top }"
        role="status"
        data-testid="shot-tip"
      >
        <div class="font-semibold text-ink">{{ tip.shot.player ?? 'Unknown' }}</div>
        <div class="mt-0.5 text-ink-muted">{{ tip.result }} · {{ periodLabel(tip.shot.period) }} {{ tip.shot.clock }}</div>
        <div v-if="tip.shot.description" class="mt-1 text-ink-dim">{{ tip.shot.description }}</div>
      </div>
    </div>

    <!-- by zone -->
    <dl class="mt-4 grid grid-cols-1 gap-1.5 text-sm" data-testid="shot-zones">
      <div v-for="z in zones" :key="z.zone" class="grid grid-cols-[minmax(0,1fr)_3.5rem_3rem] items-center gap-3">
        <dt class="relative isolate truncate text-ink-muted">
          <span
            class="absolute inset-y-0 left-0 -z-10 rounded bg-surface-2"
            :style="{ width: z.attempts ? `${(z.made / z.attempts) * 100}%` : '0' }"
            aria-hidden="true"
          />
          <span class="pl-1.5">{{ z.label }}</span>
        </dt>
        <dd class="text-right text-ink tabular">{{ z.made }}/{{ z.attempts }}</dd>
        <dd class="text-right font-semibold text-ink tabular">{{ pct(z.made, z.attempts) }}</dd>
      </div>
    </dl>

    <details class="mt-3 text-xs text-ink-muted">
      <summary class="cursor-pointer select-none hover:text-ink">Show every shot as a table</summary>
      <table :id="tableId" class="mt-2 w-full tabular">
        <thead>
          <tr class="text-left text-ink-dim">
            <th class="py-1 font-semibold">Player</th>
            <th class="py-1 font-semibold">When</th>
            <th class="py-1 text-right font-semibold">Distance</th>
            <th class="py-1 text-right font-semibold">Result</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="shot in visible" :key="shot.id" class="border-t border-line">
            <td class="py-1 pr-2">{{ shot.player ?? 'Unknown' }}</td>
            <td class="py-1 pr-2">{{ periodLabel(shot.period) }} {{ shot.clock }}</td>
            <td class="py-1 text-right">{{ Math.round(distance(shot)) }} ft</td>
            <td class="py-1 text-right font-semibold" :class="shot.made ? 'text-ink' : 'text-ink-dim'">
              {{ shot.made ? 'Made' : 'Missed' }} {{ shot.points }}
            </td>
          </tr>
        </tbody>
      </table>
    </details>
  </section>
</template>
