<script setup lang="ts">
import { ref, watch } from 'vue'
import { prefersReducedMotion } from '@/lib/motion'
import { rollTo } from '@/lib/scoreRoll'

/**
 * A score that ticks when it changes (live games): each digit rolls forward like an odometer
 * (…8, 9, 0, 1 rather than back down) and the points just scored float up above it.
 * The digits stay real text, so screen readers, copy and tests get the plain number.
 */
const props = defineProps<{ value: number | null }>()

interface Column {
  /** 0 for ones, 1 for tens… (the key, so a column keeps its element while it rolls). */
  place: number
  digit: number
  /** Where the strip (0-9 three times over) sits: `digit` when settled, further along while rolling past 9. */
  pos: number
  /** Jump without animating (back to the strip's first cycle). */
  snap: boolean
}

function columnsFor(value: number): Column[] {
  const digits = String(value).split('').map(Number)
  return digits.map((digit, i) => ({ place: digits.length - 1 - i, digit, pos: digit, snap: false }))
}

const columns = ref<Column[]>(props.value == null ? [] : columnsFor(props.value))
const gained = ref(0)
const gainKey = ref(0)

watch(
  () => props.value,
  (now, before) => {
    if (now == null) return void (columns.value = [])
    if (before == null || now === before || prefersReducedMotion()) return void (columns.value = columnsFor(now))
    const forward = now > before
    const previous = new Map(columns.value.map((c) => [c.place, c]))
    columns.value = columnsFor(now).map((column) => {
      const old = previous.get(column.place)
      if (!old) return column
      if (old.digit === column.digit) return { ...column, pos: old.pos }
      return { ...column, pos: rollTo(old.pos, column.digit, forward) }
    })
    if (forward) {
      gained.value = now - before
      gainKey.value++
    }
  },
)

/** After rolling past 9, move the strip back to its first cycle without animating. */
function settle(column: Column) {
  if (column.pos < 10) return
  column.snap = true
  column.pos = column.digit
  requestAnimationFrame(() => requestAnimationFrame(() => (column.snap = false)))
}
</script>

<template>
  <span class="score-roll" :class="gained ? 'is-gaining' : ''" data-testid="score">
    <template v-if="value == null">–</template>
    <span
      v-for="column in columns"
      :key="column.place"
      class="score-digit"
      :class="column.snap ? 'score-digit-snap' : ''"
      :style="{ '--pos': column.pos }"
      @transitionend="settle(column)"
      >{{ column.digit }}</span
    >
    <span v-if="gained" :key="gainKey" class="score-gain" :data-gain="`+${gained}`" aria-hidden="true" @animationend="gained = 0" />
  </span>
</template>
