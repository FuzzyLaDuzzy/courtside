<script setup lang="ts">
import { ref, watch } from 'vue'
import { prefersReducedMotion } from '@/lib/motion'

/**
 * A score that ticks when it changes (live games): each digit that changes slides out as the new
 * one slides in (upward when the score rises), and the points just scored float up above it.
 *
 * Every digit is plain text in its own box and moves by its own height (percentages, not em), so it
 * lines up at any text size: Android scales the app's text with the phone's font-size setting.
 */
const props = defineProps<{ value: number | null }>()

interface Column {
  /** 0 for ones, 1 for tens… (the key, so a column keeps its box while it changes). */
  place: number
  digit: string
  /** The digit sliding out, while it does. */
  old: string | null
  up: boolean
  /** Bumped on every change, to restart the slide. */
  turn: number
}

function columnsFor(value: number, previous?: Map<number, Column>, up = true): Column[] {
  const digits = String(value).split('')
  return digits.map((digit, i) => {
    const place = digits.length - 1 - i
    const before = previous?.get(place)
    if (!previous) return { place, digit, old: null, up, turn: 0 }
    if (!before) return { place, digit, old: '', up, turn: 1 } // a new column (99 -> 101) slides in
    if (before.digit === digit) return before
    return { place, digit, old: before.digit, up, turn: before.turn + 1 }
  })
}

const columns = ref<Column[]>(props.value == null ? [] : columnsFor(props.value))
const gained = ref(0)
const gainKey = ref(0)

watch(
  () => props.value,
  (now, before) => {
    if (now == null) return void (columns.value = [])
    if (before == null || now === before || prefersReducedMotion()) return void (columns.value = columnsFor(now))
    columns.value = columnsFor(now, new Map(columns.value.map((c) => [c.place, c])), now > before)
    if (now > before) {
      gained.value = now - before
      gainKey.value++
    }
  },
)
</script>

<template>
  <span class="score-roll" :class="gained ? 'is-gaining' : ''" data-testid="score">
    <template v-if="value == null">–</template>
    <span v-for="column in columns" :key="column.place" class="score-digit" :class="column.up ? '' : 'is-down'">
      <span :key="column.turn" class="score-digit-now" :class="column.turn ? 'is-new' : ''">{{ column.digit }}</span>
      <span
        v-if="column.old !== null"
        :key="`old-${column.turn}`"
        class="score-digit-old"
        :data-digit="column.old"
        aria-hidden="true"
        @animationend="column.old = null"
      />
    </span>
    <span v-if="gained" :key="gainKey" class="score-gain" :data-gain="`+${gained}`" aria-hidden="true" @animationend="gained = 0" />
  </span>
</template>
